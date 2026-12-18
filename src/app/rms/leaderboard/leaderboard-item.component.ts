import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { LeaderboardItem } from './leaderboard.component';

import { getTrackGap, TrackGap } from '../pitwall';

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    selector: 'leaderboard-item',
    styleUrls: ['leaderboard.component.scss'],
    templateUrl: 'leaderboard-item.component.html',
    standalone: false
})
export class LeaderboardItemComponent {
  @Input() fields: string[];
  @Input() item: LeaderboardItem;
  @Input() ranked: LeaderboardItem[];
  @Input() best: number[];

  abs(n: number) {
    return n < 0 ? -n : n;
  }

  // race gaps, compared on the same lap: to the car one place ahead (interval)
  // or to the leader; null for the leader itself or without times
  gapTo(item: LeaderboardItem, ahead: number): TrackGap | null {
    const other = item.position >= ahead && this.ranked ? this.ranked[item.position - ahead] : null;
    return other && other !== item ? getTrackGap(item.times, item.laps, other.times) : null;
  }

  leaderGap(item: LeaderboardItem) {
    return this.gapTo(item, item.position);
  }

  floor(n: number) {
    return n === undefined || n === null || isNaN(n) ? '' : Math.floor(n);
  }
}
