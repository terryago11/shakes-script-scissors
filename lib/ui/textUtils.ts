/** A number with what it counts: "1 line", "1,234 lines", "2 speeches". */
export const countOf = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
