// Create a unique three-letter driver code from a name, e.g. "Anna" -> "ANN".
export function getDriverCode(name: string, otherCodes: string[]): string {
  const chars = (name || '').replace(/\W/g, '').toUpperCase();  // TODO: proper Unicode support
  for (let n = 2; n < chars.length; ++n) {
    const s = chars.slice(0, 2) + chars[n];
    if (otherCodes.indexOf(s) === -1) {
      return s;
    }
  }
  return undefined;
}
