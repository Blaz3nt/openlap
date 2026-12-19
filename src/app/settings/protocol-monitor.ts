/*
 * Decoding for the protocol monitor: turns raw Control Unit messages into
 * readable text, and labels each byte of the status message by what is known
 * about it. Messages are ASCII; most data bytes carry a 4-bit value in their
 * low nibble (e.g. '0'..'?' for 0..15).
 */

export type Certainty = 'known' | 'guess' | 'unknown';

export interface ByteLabel {
  label: string;
  certainty: Certainty;
}

const MODE_BITS = ['fuel', 'real fuel', 'pit lane adapter', 'lap counter'];

// What each byte of a '?:' status message means. "known": decoded and used by
// this app; "guess": documented by carreralib but not yet used here; the rest
// is not documented anywhere we have read.
export function statusByteLabel(index: number): ByteLabel {
  if (index == 0 || index == 1) {
    return {label: 'header', certainty: 'known'};
  } else if (index >= 2 && index <= 9) {
    return {label: 'fuel ' + (index - 1), certainty: 'known'};
  } else if (index == 10) {
    return {label: 'start lights', certainty: 'known'};
  } else if (index == 11) {
    return {label: 'mode', certainty: 'known'};
  } else if (index == 12 || index == 13) {
    return {label: 'pit lane ' + (index == 12 ? 'lo' : 'hi'), certainty: 'known'};
  } else if (index == 14) {
    return {label: 'display (6/8 cars)', certainty: 'known'};
  } else if (index == 15) {
    // changes whenever any other byte changes
    return {label: 'checksum?', certainty: 'guess'};
  } else {
    return {label: 'byte ' + index, certainty: 'unknown'};
  }
}

export function nibble(byte: number) {
  return byte & 0x0f;
}

export function hex(byte: number) {
  return byte.toString(16).toUpperCase().padStart(2, '0');
}

export function printable(bytes: number[]) {
  return bytes.map(b => b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '·').join('');
}

export function isStatus(bytes: number[]) {
  return bytes.length >= 16 && bytes[0] == 0x3f && bytes[1] == 0x3a;  // '?:'
}

export function isTimer(bytes: number[]) {
  return bytes.length >= 12 && bytes[0] == 0x3f && bytes[1] >= 0x31 && bytes[1] <= 0x38;  // '?1'..'?8'
}

export function isVersion(bytes: number[]) {
  return bytes.length == 6 && bytes[0] == 0x30;  // '0'
}

export function describeMode(value: number) {
  const on = MODE_BITS.filter((_, bit) => value & (1 << bit));
  return on.length ? on.join(', ') : 'none';
}

export function describeStatus(bytes: number[]) {
  const fuel = bytes.slice(2, 10).map(nibble).join(' ');
  const pit = nibble(bytes[12]) | (nibble(bytes[13]) << 4);
  const pitCars = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => pit & (1 << i)).map(i => i + 1);
  return `fuel ${fuel} · start ${nibble(bytes[10])} · mode ${describeMode(nibble(bytes[11]))}` +
    ` · in pit ${pitCars.length ? pitCars.join(',') : 'none'}` +
    (bytes.length > 14 ? ` · display ${nibble(bytes[14])}` : '');
}

export function describeTimer(bytes: number[]) {
  const n = (i: number) => nibble(bytes[i]);
  const time = (n(2) << 24) | (n(3) << 28) | (n(4) << 16) | (n(5) << 20) |
    (n(6) << 8) | (n(7) << 12) | (n(8) << 0) | (n(9) << 4);
  return `car ${n(1)} · sensor ${n(10)} · ${(time >>> 0)} ms`;
}

const J_ADDRESSES: {[address: number]: string} = {
  0: 'speed',
  1: 'brake',
  2: 'fuel tank',
  6: 'position tower',
  7: 'finished',
  17: 'lap counter (high)',
  18: 'lap counter (low)'
};

const BUTTONS: {[id: number]: string} = {
  1: 'Pace Car/ESC',
  2: 'Start/Enter',
  5: 'Speed',
  6: 'Brake',
  7: 'Fuel',
  8: 'Code'
};

// readable form of a command the app sent
export function describeCommand(bytes: number[]) {
  const cmd = String.fromCharCode(bytes[0]);
  const n = (i: number) => nibble(bytes[i]);
  switch (cmd) {
  case 'J': {
    const address = n(1) | ((n(2) & 1) << 4);
    const car = n(2) >> 1;
    const what = J_ADDRESSES[address] || 'address ' + address;
    return `set ${what} · car ${car + 1} · value ${n(3)}` + (bytes.length > 5 ? ` · repeat ${n(4)}` : '');
  }
  case 'T':
    return `press ${BUTTONS[n(1)] || 'button ' + n(1)}`;
  case ':': {
    const mask = n(1) | (n(2) << 4);
    const cars = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => mask & (1 << i)).map(i => i + 1);
    return `ignore cars ${cars.length ? cars.join(',') : 'none'}`;
  }
  case '=':
    return 'reset timer';
  case '0':
    return 'request version';
  default:
    return `command '${cmd}'`;
  }
}
