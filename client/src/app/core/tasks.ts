/**
 * The task editor is a textarea where each line is one task. Bullet characters
 * pasted from Word or Markdown ("•", "-", "*") are stripped from line starts.
 */
export function linesToTasks(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[•\-*–]\s+)?/, '').trim())
    .filter((line) => line.length > 0);
}

export function tasksToLines(tasks: { text: string }[]): string {
  return tasks.map((t) => t.text).join('\n');
}
