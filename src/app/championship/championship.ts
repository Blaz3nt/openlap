import { Championship, Championships, ChampionshipResult, ChampionshipRound, RaceOptions } from '../app-settings';

export function getCurrentChampionship(championships: Championships): Championship {
  return championships.championships.find(c => c.id == championships.current);
}

// Create a championship and make it the current one; scoring is copied from the
// current championship, if any, so a new season keeps the same rules.
export function addChampionship(championships: Championships, name: string): Championships {
  const template = getCurrentChampionship(championships) || new Championship();
  const championship = Object.assign(new Championship(), {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: name.trim(),
    created: Date.now(),
    points: [...template.points],
    fastestLap: template.fastestLap,
    rounds: []
  });
  return Object.assign(new Championships(), championships, {
    current: championship.id,
    championships: [...championships.championships, championship]
  });
}

export function updateChampionship(championships: Championships, id: string, changes: Partial<Championship>): Championships {
  return Object.assign(new Championships(), championships, {
    championships: championships.championships.map(c => {
      return c.id == id ? Object.assign(new Championship(), c, changes) : c;
    })
  });
}

export function removeChampionship(championships: Championships, id: string): Championships {
  const remaining = championships.championships.filter(c => c.id != id);
  return Object.assign(new Championships(), championships, {
    // fall back to the most recently created championship
    current: championships.current == id ? remaining[remaining.length - 1]?.id : championships.current,
    championships: remaining
  });
}

export function addRound(championships: Championships, round: ChampionshipRound): Championships {
  const current = getCurrentChampionship(championships);
  return current ? updateChampionship(championships, current.id, {rounds: [...current.rounds, round]}) : null;
}

export interface RaceResult {
  id: number;
  position: number;
  time: number;
  laps: number;
  best: number[];
  driver?: { name: string };
}

export interface Standing {
  id: number;
  name?: string;
  points: number;
  races: number;
  wins: number;
  positions: number[];  // number of finishes per position, for countback
}

export function parsePoints(s: string): number[] {
  return (s || '').split(/[\s,;]+/).map(v => parseInt(v)).filter(v => !isNaN(v) && v >= 0);
}

export function formatPoints(points: number[]): string {
  return (points || []).join(', ');
}

export function createRound(items: RaceResult[], options: RaceOptions): ChampionshipRound {
  // only driven cars (not Autonomous Car 7 or Pace Car 8) that actually took part,
  // i.e. crossed the start/finish line
  const results = items.filter(item => item.id < 6 && item.time !== undefined && !isNaN(item.time));
  results.sort((lhs, rhs) => lhs.position - rhs.position);
  let fastest: number = undefined;
  let fastestTime = Infinity;
  for (const item of results) {
    if (item.laps > 0 && item.best[0] && item.best[0] < fastestTime) {
      fastestTime = item.best[0];
      fastest = item.id;
    }
  }
  return {
    date: Date.now(),
    laps: options.laps,
    time: options.time,
    results: results.map((item, index) => <ChampionshipResult>{
      id: item.id,
      name: item.driver?.name?.trim(),
      position: index,
      laps: item.laps,
      time: item.time,
      bestlap: item.best[0],
      fastest: item.id == fastest
    })
  };
}

export function getPoints(result: ChampionshipResult, championship: Championship): number {
  const points = championship.points[result.position] || 0;
  return points + (result.fastest ? championship.fastestLap || 0 : 0);
}

function compareStandings(lhs: Standing, rhs: Standing) {
  if (lhs.points != rhs.points) {
    return rhs.points - lhs.points;
  }
  // countback: most wins, then most second places, etc.
  const n = Math.max(lhs.positions.length, rhs.positions.length);
  for (let i = 0; i != n; ++i) {
    const diff = (rhs.positions[i] || 0) - (lhs.positions[i] || 0);
    if (diff) {
      return diff;
    }
  }
  return (lhs.name || '').localeCompare(rhs.name || '') || (lhs.id - rhs.id);
}

// Standings are per driver, not per car: drivers are identified by name, so
// different people may share a car across rounds, and a driver may switch cars.
// Unnamed drivers fall back to their car number.
function driverKey(result: ChampionshipResult) {
  const name = (result.name || '').trim().toLowerCase();
  return name ? 'name:' + name : 'car:' + result.id;
}

export function getStandings(championship: Championship): Standing[] {
  const standings = new Map<string, Standing>();
  for (const round of championship.rounds) {
    for (const result of round.results) {
      const key = driverKey(result);
      let s = standings.get(key);
      if (!s) {
        s = {id: result.id, points: 0, races: 0, wins: 0, positions: []};
        standings.set(key, s);
      }
      s.id = result.id;  // most recent car, only used to name unnamed drivers
      s.name = result.name || s.name;
      s.points += getPoints(result, championship);
      s.races += 1;
      s.wins += result.position == 0 ? 1 : 0;
      s.positions[result.position] = (s.positions[result.position] || 0) + 1;
    }
  }
  return Array.from(standings.values()).sort(compareStandings);
}
