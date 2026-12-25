#!/usr/bin/env python3
"""
Converts the TEI XML that the Folger publishes to the form the DraCor corpus has, for a play DraCor
does not have (The Two Noble Kinsmen).

    python3 scripts/normalize-folger-tei.py <input.xml> <output.xml>

The Folger tags every word and marks where each printed line begins:

    <sp who="#Arcite_TNK"><speaker>…</speaker><ab><milestone unit="ftln" xml:id="ftln-0286" ana="#verse"/><w>…

DraCor has the words of each line together. This script writes the same:

    <l xml:id="ftln-0286" n="1.1.253" part="I">…</l>          verse; `part` for a line two people share
    <p><lb xml:id="ftln-0679" n="2.1.27"/>…<lb/>…</p>          prose
    <seg type="song"><l>…</l></seg>                           a whole song or poem, marked as the Folger does

- A verse line too long for the page has its last word on a line of its own ("turnunder"). It is one line here.
- A direction inside a speech stands in the line it follows, or in the next one if it says how that is spoken.
- Quotations get their quotation marks, and a dash has a space after it ("farewell all.— Once more").

It stops with an error rather than leave out a word, or a tag it does not know.
"""

import re
import sys
import xml.etree.ElementTree as ET
from itertools import groupby
from xml.sax.saxutils import escape, quoteattr

XML_ID = "{http://www.w3.org/XML/1998/namespace}id"
WORDS = ("w", "c", "pc")
#: Page breaks and headers, line breaks of the page, and where the Folger's other editions read differently
NOT_TEXT = ("pb", "fw", "lb", "app", "milestone")
INLINE = ("q", "title", "hi", "foreign", "sound", "ab", "seg")


def tag_of(el):
    return el.tag.rsplit("}", 1)[-1] if isinstance(el.tag, str) else None  # None for a comment


def tidy(text):
    return re.sub(r"\s+", " ", text).strip()


def tidy_words(text):
    """The words of a line. With no space after a dash, the app would take the words around it for one."""
    return re.sub(r"—(?=[\w’])", "— ", tidy(text))


def has_quotation_marks(el):
    return tag_of(el) == "q" or (tag_of(el) == "title" and el.get("rend") == "quotes")


def is_line_start(el):
    return tag_of(el) == "milestone" and el.get("unit") == "ftln"


def is_turnunder(milestone):
    return "turnunder" in (milestone.get("rend") or "")


def unknown(el, where):
    sys.exit(f"ERROR: <{tag_of(el)}> inside {where} is not something this script knows")


def text_of(el):
    """The words of a heading, a speaker's name or a direction."""
    parts = []
    for child in el:
        tag = tag_of(child)
        if tag in WORDS:
            parts.append("".join(child.itertext()))
        elif tag in INLINE or tag == "stage":
            text = text_of(child)
            parts.append(f"“{text}”" if has_quotation_marks(child) else text)
        elif tag == "lb":
            parts.append(" ")  # there is no other space where a line of the page ends
        elif tag and tag not in NOT_TEXT:
            unknown(child, tag_of(el))
    return tidy("".join(parts))


def attributes(**values):
    return "".join(f" {name.replace('xml_', 'xml:')}={quoteattr(value)}" for name, value in values.items() if value)


def direction(stage):
    """
    One direction. Of type "mixed" it has several inside it; the part that brings people on or takes
    them off counts then, because it decides who is on stage.
    """
    parts = [part for part in stage.iter() if tag_of(part) == "stage"]
    moves = [part for part in parts if part.get("type") in ("entrance", "exit")]
    if stage.get("type") == "mixed" and len({part.get("type") for part in moves}) > 1:
        sys.exit(f"ERROR: {stage.get(XML_ID)} brings people on and takes others off. Only one of the two would count")
    chosen = moves[0] if stage.get("type") == "mixed" and moves else stage
    attrs = attributes(type=chosen.get("type"), who=chosen.get("who"), xml_id=stage.get(XML_ID))
    return f"<stage{attrs}>{escape(text_of(stage))}</stage>"


class Line:
    """One line of a speech: its words, with the directions between them."""

    def __init__(self, milestone, song):
        self.id = milestone.get(XML_ID)
        self.number = milestone.get("n")
        self.kind = milestone.get("ana")
        self.previous = milestone.get("prev")
        self.goes_on = bool(milestone.get("next"))
        self.song = song
        self.content = []  # words as strings, directions as elements

    @property
    def has_direction(self):
        return any(not isinstance(part, str) for part in self.content)

    def add_words(self, text):
        self.content.append(text)

    def write(self, joined):
        """`joined` has the line that each turned-under word went to."""
        # Words on both sides of a direction are tidied apart: spaces beside it belong to neither
        parts, words = [], ""
        for part in [*self.content, None]:
            if isinstance(part, str):
                words += part
                continue
            parts.append(escape(tidy_words(words)))
            words = ""
            if part is not None:
                parts.append(direction(part))
        text = " ".join(part for part in parts if part)
        if self.kind == "#prose":
            return f"<lb{attributes(xml_id=self.id, n=self.number)}/>{text}"
        previous = self.previous and "#" + joined.get(self.previous.lstrip("#"), self.previous.lstrip("#"))
        part = "I" if self.goes_on else "F" if previous else None
        ana = self.kind if self.kind == "#short" else None
        return f"<l{attributes(xml_id=self.id, n=self.number, part=part, prev=previous, ana=ana)}>{text}</l>"


class Speech:
    """Reads the lines of an <sp>."""

    def __init__(self, sp):
        self.lines = []
        self.joined = {}  # turned-under line id -> the line it is part of
        self.waiting = []  # directions that go with the next line
        self.before = []  # directions beside the speaker's name
        self.opening = ""  # a quotation mark that waits for its first word
        self.speaker = ""
        self.at_line_end = False
        self.read_all(sp, None)
        if self.waiting:
            sys.exit(f"ERROR: no line follows a direction in {sp.get(XML_ID)}")

    def read_all(self, el, song):
        children = [child for child in el if tag_of(child)]
        for child, following in zip(children, [*children[1:], None]):
            if following is not None and is_line_start(following) and not is_turnunder(following):
                self.at_line_end = True  # not every line has an <lb> at its end
            self.read(child, song)

    def read(self, el, song):
        tag = tag_of(el)
        if tag in WORDS:
            text = "".join(el.itertext())
            if not self.lines:
                sys.exit(f"ERROR: {text!r} stands before the first line of a speech")
            self.lines[-1].add_words(self.opening + text)
            self.opening = ""
            self.at_line_end = False
        elif tag == "speaker":
            self.speaker = text_of(el)
        elif is_line_start(el):
            self.start_line(el, song)
        elif tag == "stage":
            self.place(el)
        elif tag == "lb":
            self.at_line_end = True
        elif tag in INLINE:
            is_quoted = has_quotation_marks(el)
            if is_quoted:
                self.opening += "“"
            self.read_all(el, el if tag == "seg" else song)
            if is_quoted:
                self.lines[-1].add_words("”")
        elif tag not in NOT_TEXT:
            unknown(el, "a speech")

    def start_line(self, milestone, song):
        if is_turnunder(milestone):
            line = self.lines[-1]
            if milestone.get("prev") != f"#{line.id}" and self.joined.get(milestone.get("prev", "").lstrip("#")) != line.id:
                sys.exit(f"ERROR: {milestone.get(XML_ID)} does not continue the line before it")
            self.joined[milestone.get(XML_ID)] = line.id
            line.goes_on = bool(milestone.get("next"))
            line.add_words(" ")
        else:
            self.lines.append(Line(milestone, song))
            self.lines[-1].content += self.waiting
            self.waiting = []
        self.at_line_end = False

    def place(self, stage):
        if not self.lines:
            self.before.append(stage)
            return
        line = self.lines[-1]
        # "To Emilia." and "Sings." at the end of a line are about the next one. So is a second direction there
        is_about_next = self.at_line_end and (stage.get("type") == "delivery" or line.has_direction)
        if is_about_next or (self.waiting and self.at_line_end):
            self.waiting.append(stage)
        else:
            line.content.append(stage)

    def write(self):
        out = []
        for song, lines in groupby(self.lines, key=lambda line: line.song):
            if song is not None:
                out.append(f"<seg{attributes(type=song.get('type'))}>")
            for is_prose, group in groupby(lines, key=lambda line: line.kind == "#prose"):
                written = [line.write(self.joined) for line in group]
                out += ["<p>", *written, "</p>"] if is_prose else written
            if song is not None:
                out.append("</seg>")
        return out


def write_units(div):
    """The directions and speeches of a scene, a prologue or an epilogue."""
    out = []
    for unit in div:
        tag = tag_of(unit)
        if tag == "stage":
            out.append(direction(unit))
        elif tag == "label":
            out.append(f"<label{attributes(xml_id=unit.get(XML_ID))}>{escape(text_of(unit))}</label>")
        elif tag == "sp":
            speech = Speech(unit)
            out.append(f"<sp{attributes(who=unit.get('who'), xml_id=unit.get(XML_ID))}>")
            out.append(f"<speaker>{escape(speech.speaker)}</speaker>")
            out += [direction(stage) for stage in speech.before]
            out += speech.write()
            out.append("</sp>")
        elif tag and tag not in NOT_TEXT and tag not in ("head", "div2"):
            unknown(unit, "a scene")
    return out


def heading(div, default):
    head = next((child for child in div if tag_of(child) == "head"), None)
    return f"<head>{escape(text_of(head) if head is not None else default)}</head>"


def write_scene(scene, number, scene_id):
    kind = scene.get("type")
    if kind not in ("scene", "epilogue", "prologue"):
        sys.exit(f"ERROR: a scene of type {kind!r}")
    title = f"Scene {number}" if kind == "scene" else kind.capitalize()
    n = str(number) if kind == "scene" else None
    return [f"<div{attributes(type=kind, n=n, xml_id=scene_id)}>", heading(scene, title), *write_units(scene), "</div>"]


def write_body(body, play_id):
    out, act_number = [], 0
    for div in body:
        kind = div.get("type") if tag_of(div) == "div1" else None
        if kind == "act":
            act_number += 1
            out += [f'<div type="act" n="{act_number}">', heading(div, f"ACT {act_number}")]
            number = 0
            for scene in (child for child in div if tag_of(child) == "div2"):
                number += scene.get("type") == "scene"
                name = number if scene.get("type") == "scene" else scene.get("type")
                out += write_scene(scene, number, f"{play_id}.{act_number}.{name}")
            out.append("</div>")
        elif kind in ("prologue", "epilogue"):
            # An act of its own, as in the first version of this script: saved projects refer to it that way
            head = heading(div, kind.upper())
            out += [f'<div type="act" n="{kind}">', head, f'<div type="scene" n="1" xml:id="{play_id}.{kind}.1">', head]
            out += [*write_units(div), "</div>", "</div>"]
        elif kind or (tag_of(div) and tag_of(div) not in NOT_TEXT):
            unknown(div, "the play")
    return out


def write_cast(root):
    """The characters of <particDesc>. Unnamed members of a group have no <role>."""
    out, seen = [], set()
    for person in (el for el in root.iter() if tag_of(el) == "person"):
        person_id = person.get(XML_ID)
        if not person_id or person_id in seen:
            continue
        seen.add(person_id)
        name = next((el.text.strip() for el in person.iter() if tag_of(el) == "name" and el.text), None)
        out.append(f"<castItem{attributes(sameAs=f'#{person_id}')}>")
        if name:
            out.append(f"<role><name>{escape(name)}</name></role>")
        out.append("</castItem>")
    return out


def letters_in(root, but_not):
    """All letters of the words inside `root`, in order. Spaces and quotation marks are not in the source."""
    if tag_of(root) in but_not:
        return ""
    text = (root.text or "") + "".join(letters_in(child, but_not) + (child.tail or "") for child in root)
    return re.sub(r"[\s“”]", "", text)


def check_nothing_is_lost(body, written):
    """Every letter of the source has to be in the result, in the same order. Headings are repeated, so not those."""
    source = letters_in(body, ("fw", "app", "head"))
    result = letters_in(ET.fromstring(f"<body>{''.join(written)}</body>"), ("head",))
    if source != result:
        at = next((i for i, (a, b) in enumerate(zip(source, result)) if a != b), min(len(source), len(result)))
        around = slice(max(at - 30, 0), at + 30)
        sys.exit(f"ERROR: the text differs from the source: {source[around]!r} became {result[around]!r}")


def main(input_path, output_path):
    root = ET.parse(input_path).getroot()
    find = lambda tag: next(el for el in root.iter() if tag_of(el) == tag)
    title = tidy(find("title").text)
    licence = find("licence")
    play_id = next(el.get("who") for el in find("body").iter() if tag_of(el) == "sp").rsplit("_", 1)[1]
    body = write_body(find("body"), play_id)
    check_nothing_is_lost(find("body"), body)
    out = [
        '<?xml version="1.0" encoding="utf-8"?>',
        '<TEI xmlns="http://www.tei-c.org/ns/1.0">',
        "<teiHeader>", "<fileDesc>", "<titleStmt>", f"<title>{escape(title)}</title>", "</titleStmt>",
        "<publicationStmt>", f"<publisher>{escape(tidy(find('publisher').text))}</publisher>", # the licence asks for both
        f"<availability><licence target={quoteattr(licence.get('target'))}>{escape(tidy(licence.text))}</licence></availability>", "</publicationStmt>",
        "<notesStmt><note>Converted for ShakesScriptScissors with scripts/normalize-folger-tei.py</note></notesStmt>",
        "</fileDesc>", "</teiHeader>",
        "<text>", "<front>", "<castList>", *write_cast(root), "</castList>", "</front>",
        "<body>", *body, "</body>", "</text>", "</TEI>",
    ]
    with open(output_path, "w", encoding="utf-8") as f:
        f.write("\n".join(out))
    count = lambda tag: sum(line.startswith(f"<{tag}") for line in out)
    print(f"Written: {output_path} ({count('sp ')} speeches, {count('l ') + count('lb ')} lines)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(f"Usage: {sys.argv[0]} <input.xml> <output.xml>")
    main(*sys.argv[1:])
