import { Track, TrackRecord, Tracks } from '../app-settings';

export function createTrackId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function getCurrentTrack(tracks: Tracks): Track {
  return tracks.tracks.find(t => t.id == tracks.current);
}

export function addTrack(tracks: Tracks, name: string): Tracks {
  const track = {id: createTrackId(), name: name.trim()};
  return Object.assign(new Tracks(), tracks, {
    current: track.id,  // a new track is the one being set up
    tracks: [...tracks.tracks, track]
  });
}

export function updateTrack(tracks: Tracks, id: string, changes: Partial<Track>): Tracks {
  return Object.assign(new Tracks(), tracks, {
    tracks: tracks.tracks.map(t => t.id == id ? Object.assign({}, t, changes) : t)
  });
}

export function removeTrack(tracks: Tracks, id: string): Tracks {
  return Object.assign(new Tracks(), tracks, {
    current: tracks.current == id ? undefined : tracks.current,
    tracks: tracks.tracks.filter(t => t.id != id)
  });
}

// The fastest lap on a track for a session type: practice, qualifying or race.
// Records from before per-type records were kept count for their own type.
export function getModeRecord(track: Track, mode: string): TrackRecord {
  const record = track?.records?.[mode];
  const overall = track?.record?.mode == mode ? track.record : undefined;
  if (record && overall) {
    return overall.time < record.time ? overall : record;
  }
  return record || overall;
}

// Saves a lap as the track's record and/or as the record for its session type.
// Returns the updated tracks, or null if the lap beats neither.
export function setTrackRecord(tracks: Tracks, id: string, record: TrackRecord): Tracks {
  const track = tracks.tracks.find(t => t.id == id);
  if (!track) {
    return null;
  }
  const changes: Partial<Track> = {};
  if (!track.record || record.time < track.record.time) {
    changes.record = record;
  }
  const modeRecord = getModeRecord(track, record.mode);
  if (!modeRecord || record.time < modeRecord.time) {
    changes.records = Object.assign({}, track.records, {[record.mode]: record});
  }
  return Object.keys(changes).length ? updateTrack(tracks, id, changes) : null;
}
