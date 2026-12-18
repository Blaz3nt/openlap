// Pit wall calculations: live delta to a driver's best lap, and fuel strategy.

export const FUEL_MAX = 15;  // a full tank, as the Control Unit reports it

export interface Delta {
  value: number;  // milliseconds; negative is faster than the reference
  live: boolean;  // true while the lap is in progress (from sector splits)
}

// Delta to the driver's own best lap. With sector sensors the delta is live:
// the time into the current lap at the last sector passed, against the time
// into the best lap at the same sector. Otherwise it is the last lap against
// the best lap, or against the previous best if the last lap was a new best.
export function getDelta(times: number[][], last: number[], best: number[], previousBest?: number): Delta {
  const n = times.length;
  let bestRow = -1;
  let bestTime = Infinity;
  for (let i = 1; i < n; ++i) {
    const t = times[i][0] - times[i - 1][0];
    if (t < bestTime) {
      bestTime = t;
      bestRow = i - 1;
    }
  }
  const current = times[n - 1];
  if (current && current.length > 1 && bestRow >= 0) {
    let j = current.length - 1;
    while (j > 0 && current[j] === undefined) {
      --j;
    }
    const ref = times[bestRow];
    if (j > 0 && ref[j] !== undefined) {
      return {value: (current[j] - current[0]) - (ref[j] - ref[0]), live: true};
    }
  }
  if (last[0]) {
    const reference = last[0] == best[0] ? previousBest : best[0];
    if (reference && isFinite(reference)) {
      return {value: last[0] - reference, live: false};
    }
  }
  return null;
}

export interface FuelState {
  stintLap: number;  // lap count when the current stint started
  stintFuel: number;  // fuel level at that point
  rate?: number;  // fuel used per lap, from this or the previous stint
  lastFuel?: number;
}

export interface FuelStrategy {
  rate?: number;  // fuel units per lap
  laps?: number;  // laps left on the fuel in the tank
  tankLaps?: number;  // laps on a full tank
  remaining?: number;  // laps left in the session, if it has an end
  boxIn?: number;  // laps that can still be completed before stopping
  stops?: number;  // pit stops still needed
  plan?: 'nostop' | 'box';
}

// Updates a car's fuel state for a new reading and returns the strategy.
// `fuelAtLine` holds the fuel level each time the car crossed the line.
export function updateFuel(state: FuelState, laps: number, fuel: number, fuelAtLine: number[], remaining?: number): FuelStrategy {
  if (fuel === undefined || fuel === null) {
    return {};
  }
  if (state.lastFuel !== undefined && fuel > state.lastFuel) {
    // refuelling: the new stint starts when the car leaves with this much fuel
    state.stintLap = laps;
    state.stintFuel = fuel;
  } else if (state.stintFuel === undefined) {
    state.stintLap = laps;
    state.stintFuel = fuel;
  }
  state.lastFuel = fuel;
  const lapsInStint = laps - state.stintLap;
  const atLine = fuelAtLine[laps];
  if (lapsInStint >= 2 && atLine !== undefined && state.stintFuel > atLine) {
    state.rate = (state.stintFuel - atLine) / lapsInStint;
  }
  const result: FuelStrategy = {remaining};
  if (!state.rate) {
    return result;
  }
  result.rate = state.rate;
  result.laps = fuel / state.rate;
  result.tankLaps = FUEL_MAX / state.rate;
  if (remaining !== undefined && remaining > 0) {
    if (result.laps >= remaining) {
      result.plan = 'nostop';
      result.stops = 0;
    } else {
      result.plan = 'box';
      result.boxIn = Math.max(0, Math.floor(result.laps));
      result.stops = Math.ceil((remaining - result.laps) / result.tankLaps);
    }
  }
  return result;
}

// Laps left in a session: from the lap count for lap races, or from the time
// left and the driver's recent pace for timed sessions.
export function getRemainingLaps(laps: number, totalLaps: number, timeLeft: number, times: number[][]): number {
  if (totalLaps) {
    return Math.max(0, totalLaps - laps);
  }
  if (timeLeft !== undefined && timeLeft !== null) {
    const recent = [];
    for (let i = times.length - 1; i >= 1 && recent.length < 3; --i) {
      recent.push(times[i][0] - times[i - 1][0]);
    }
    if (recent.length) {
      const pace = recent.reduce((a, b) => a + b, 0) / recent.length;
      return Math.ceil(timeLeft / pace);
    }
  }
  return undefined;
}

export interface TrackGap {
  laps: number;  // whole laps behind (lapped)
  time: number;  // milliseconds behind at the line, when not lapped
}

// How far a car is behind another, compared where both crossed the line on
// the same lap, as real timing does. The other car having already started its
// next lap does not make this car a lap down: only a car that crossed the line
// again before this one got there laps it. Times rows: line crossing first.
export function getTrackGap(times: number[][], laps: number, other: number[][]): TrackGap | null {
  const mine = times?.[laps]?.[0];
  const theirs = other?.[laps]?.[0];
  if (mine === undefined || theirs === undefined || isNaN(mine) || isNaN(theirs)) {
    return null;
  }
  let lapped = 0;
  for (let k = laps + 1; k < other.length; ++k) {
    if (other[k]?.[0] !== undefined && other[k][0] <= mine) {
      ++lapped;
    }
  }
  return {laps: lapped, time: mine - theirs};
}
