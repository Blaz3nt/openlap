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

// Returns the updated tracks, or null if the lap does not beat the track's record.
export function setTrackRecord(tracks: Tracks, id: string, record: TrackRecord): Tracks {
  const track = tracks.tracks.find(t => t.id == id);
  if (!track || (track.record && track.record.time <= record.time)) {
    return null;
  }
  return updateTrack(tracks, id, {record: record});
}
