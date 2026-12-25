import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Cut, Project } from "@/types/project";
import ShakespeareAnimation from "@/components/EasterEgg/ShakespeareAnimation";
import { Message, MessageArea } from "@/components/Messages";
import SettingsModal from "@/components/SettingsModal/SettingsModal";
import { useAuditionMode } from "@/lib/ui/AuditionModeContext";
import { useEditMode, type EditTool } from "@/lib/ui/EditModeContext";
import { keepPlace } from "@/lib/ui/scriptPlace";
import { useSearch } from "@/lib/ui/SearchContext";
import { useClickOutside } from "@/lib/ui/useClickOutside";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import AuditionsHeader, { useAskBeforeLeavingAuditions } from "./AuditionsHeader";
import EditToolbar from "./EditToolbar";
import { CastingIcon, DashboardIcon, GearIcon, MenuIcon, PrinterIcon, SearchIcon } from "./icons";
import Logo from "./Logo";
import { navItem } from "./navItem";
import ScriptMenu from "./ScriptMenu";
import { useScriptExports } from "./useScriptExports";

const QUIET = "text-muted hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800";
const TEXT_BUTTON = "text-xs px-3 py-1.5 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-muted transition-colors shrink-0";
const ICON_BUTTON = "p-1.5 rounded border transition-colors flex items-center gap-2 text-xs";
const ICON_BUTTON_OFF = `border-stone-200 dark:border-stone-700 hover:border-stone-300 dark:hover:border-stone-600 ${QUIET}`;

/** The bar of a project: its pages, the controls of the page that is open, Settings, and the messages. */
export default function ProjectNav({ project, activeCut }: { project: Project; activeCut: Cut | null }) {
  const { activeTool } = useEditMode();
  const { draft } = useAuditionMode();
  const pathname = usePathname();
  const home = `/projects/${project.id}`;
  const isScriptPage = pathname === home;
  const isCastingPage = pathname === `${home}/casting`;

  useAskBeforeLeavingAuditions(project.id);
  const exports = useScriptExports(activeCut);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // On leaving Edit the message about backups shows for a while, and on leaving the Cut tool Shakespeare
  const [easterEggVisible, setEasterEggVisible] = useState(false);
  const [showSaveReminder, setShowSaveReminder] = useState(false);
  const toolBefore = useRef<EditTool>("none");
  useEffect(() => {
    const before = toolBefore.current;
    toolBefore.current = activeTool;
    if (before === "cut" && activeTool !== "cut") setEasterEggVisible(true);
    const hasLeft = before !== "none" && activeTool === "none";
    setShowSaveReminder(hasLeft);
    if (!hasLeft) return;
    const timer = setTimeout(() => setShowSaveReminder(false), 8000);
    return () => clearTimeout(timer);
  }, [activeTool]);

  return (
    <header className="no-print border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 sticky top-0 z-50 relative">
      {/* `AuditionsHeader` covers this, so the keyboard must not get to it either */}
      <div inert={isCastingPage && draft !== null} className="max-w-screen-xl mx-auto px-4 h-14 flex items-center gap-3 border-b border-stone-200 dark:border-stone-800">
        <Logo />
        <ProjectTitle project={project} cutName={activeCut?.name} href={`${home}/dashboard`} isActive={pathname.startsWith(`${home}/dashboard`)} />

        <nav className="flex gap-1 shrink-0">
          <ScriptMenu href={home} isActive={isScriptPage} />
          <Link href={`${home}/casting`} className={navItem(isCastingPage)}>
            <CastingIcon />
            <span className="hidden md:inline">Casting</span>
          </Link>
          <Link href={`${home}/export`} className={navItem(pathname === `${home}/export`)}>
            <PrinterIcon size={13} />
            <span className="hidden md:inline">Cue Scripts</span>
          </Link>
        </nav>

        <div className="flex-1" />

        {isScriptPage && (
          <div className="hidden lg:flex items-center gap-1">
            <EditButton />
            <FindButton />
            <PrintButton />
          </div>
        )}
        {isScriptPage && <SmallScreenMenu />}
        {isCastingPage && <div className="flex items-center gap-1"><AuditionsButton /></div>}

        <button onClick={() => setSettingsOpen(true)} className={`shrink-0 p-1.5 rounded transition-colors ${QUIET}`} title="Settings" aria-label="Open settings">
          <GearIcon />
        </button>
        {settingsOpen && <SettingsModal project={project} onClose={() => setSettingsOpen(false)} exports={exports} />}
      </div>

      {activeTool !== "none" && <EditToolbar />}
      {isCastingPage && <AuditionsHeader />}

      <ShakespeareAnimation variant="cut" visible={easterEggVisible} onDismiss={() => setEasterEggVisible(false)} />

      <MessageArea>
        {showSaveReminder && !exports.message && (
          <Message tone="amber" onDismiss={() => setShowSaveReminder(false)}>
            Changes are saved in <strong>this app only</strong>. Download a backup: <strong>⚙ → Save Project</strong>.
          </Message>
        )}
        {exports.message && (
          <Message tone={exports.message.isError ? "red" : "green"} onDismiss={exports.dismissMessage}>
            {exports.message.text}
          </Message>
        )}
      </MessageArea>
    </header>
  );
}

/** The project's name, which leads to its dashboard. Below it the play, where the name is another, and the draft. */
function ProjectTitle({ project, cutName, href, isActive }: { project: Project; cutName?: string; href: string; isActive: boolean }) {
  const { name, playTitle } = project;
  const hasOwnName = Boolean(name && playTitle && name !== playTitle);
  const hovered = "group-hover:text-amber-700 dark:group-hover:text-amber-400";
  return (
    <Link
      href={href}
      className={`group flex flex-col justify-center min-w-0 max-w-[100px] sm:max-w-xs px-1.5 py-1 rounded transition-colors ${
        isActive ? "bg-amber-100 dark:bg-amber-900/40" : "hover:bg-stone-100 dark:hover:bg-stone-800"
      }`}
      title={name ? `${playTitle} — go to dashboard` : "Go to dashboard"}
    >
      <div className="flex items-center gap-1">
        <span className={`font-semibold text-sm truncate leading-tight transition-colors ${isActive ? "text-amber-800 dark:text-amber-300" : `text-stone-700 dark:text-stone-200 ${hovered}`}`}>
          {name || playTitle}
        </span>
        <span className={`transition-colors shrink-0 ${isActive ? "text-amber-700 dark:text-amber-400" : `text-muted ${hovered}`}`}>
          <DashboardIcon />
        </span>
      </div>
      {(hasOwnName || cutName) && (
        <span className="text-muted text-xs truncate leading-tight">
          {hasOwnName && <em>{playTitle}</em>}
          {hasOwnName && cutName && " "}
          {cutName && <span className="not-italic">({cutName})</span>}
        </span>
      )}
    </Link>
  );
}

/** ☰: the controls of the Script page, where the bar has no room for them */
function SmallScreenMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useClickOutside(ref, open, close);
  return (
    <div ref={ref} className="relative lg:hidden">
      <button onClick={() => setOpen((o) => !o)} className={`p-1.5 rounded transition-colors ${QUIET}`} title="Script controls" aria-label="Script controls menu">
        <MenuIcon />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-56 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg shadow-lg p-3 z-50 flex flex-col gap-3">
          <div className="text-xs text-muted uppercase tracking-wider font-semibold">Script controls</div>
          <EditButton onActivated={close} />
          <FindButton onActivated={close} />
          <PrintButton onActivated={close} />
        </div>
      )}
    </div>
  );
}

// `onActivated` closes the ☰ menu they stand in, where Find and Print have their name beside the icon

function EditButton({ onActivated }: { onActivated?: () => void }) {
  const { activeTool, setActiveTool } = useEditMode();
  const { viewMode, setViewMode } = useViewMode();
  if (activeTool !== "none") return null;
  return (
    <button
      onClick={() => {
        keepPlace(() => {
          setViewMode("standard"); // the other views are read-only
          setActiveTool("cut");
        });
        onActivated?.();
      }}
      className={`${TEXT_BUTTON} hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:border-amber-300 dark:hover:border-amber-800 hover:text-amber-700 dark:hover:text-amber-400`}
      title={viewMode === "standard" ? "Enter edit mode" : "Enter edit mode (will switch to Standard view)"}
    >
      ✎ Edit
    </button>
  );
}

function FindButton({ onActivated }: { onActivated?: () => void }) {
  const { searchOpen, setSearchOpen } = useSearch();
  return (
    <button
      onClick={() => { setSearchOpen(!searchOpen); onActivated?.(); }}
      title="Find in script (Cmd+F / Ctrl+F)"
      aria-label="Find in script"
      className={`${ICON_BUTTON} ${searchOpen
        ? "bg-amber-100 border-amber-300 text-amber-700 dark:bg-amber-900/40 dark:border-amber-800 dark:text-amber-400"
        : ICON_BUTTON_OFF}`}
    >
      <SearchIcon />
      {onActivated && "Find"}
    </button>
  );
}

function PrintButton({ onActivated }: { onActivated?: () => void }) {
  return (
    <button onClick={() => { onActivated?.(); window.print(); }} title="Print script" aria-label="Print script" className={`${ICON_BUTTON} ${ICON_BUTTON_OFF}`}>
      <PrinterIcon size={14} />
      {onActivated && "Print"}
    </button>
  );
}

function AuditionsButton() {
  const { draft, enter } = useAuditionMode();
  if (draft) return null; // `AuditionsHeader` covers the bar
  return (
    <button
      onClick={enter}
      className={`${TEXT_BUTTON} hover:bg-blue-50 dark:hover:bg-blue-950/30 hover:border-blue-300 dark:hover:border-blue-800 hover:text-blue-700 dark:hover:text-blue-400`}
      title="Auditions — compare and manage cast options"
    >
      Auditions
    </button>
  );
}
