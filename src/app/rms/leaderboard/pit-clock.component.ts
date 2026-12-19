import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core';

import { Subscription, interval } from 'rxjs';

// Seconds a car has been in the pit lane, counting up while it is there.
// Ticks on its own, so the leaderboard need not redraw for it.
@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    selector: 'pit-clock',
    template: '{{elapsed}}',
    standalone: false
})
export class PitClockComponent implements OnDestroy, OnInit {
  @Input() since: number;

  private subscription: Subscription;

  constructor(private ref: ChangeDetectorRef) {}

  get elapsed() {
    return this.since ? ((Date.now() - this.since) / 1000).toFixed(1) : '';
  }

  ngOnInit() {
    this.subscription = interval(100).subscribe(() => this.ref.detectChanges());
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }
}
