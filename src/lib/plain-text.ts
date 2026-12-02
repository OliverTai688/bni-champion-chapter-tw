/**
 * 阿麒's replies are shown as plain text (交流區, later LINE). The prompt asks for no Markdown;
 * this removes what still slips through so readers never see stray `**` or `#`.
 */
export function stripMarkdown(text: string) {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^(\s*)\*\s+/gm, '$1- ')
    .replace(/`([^`\n]+)`/g, '$1');
}
