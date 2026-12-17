import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

const SEGMENTS = 10;

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    selector: 'gauge',
    styleUrls: ['gauge.component.scss'],
    templateUrl: 'gauge.component.html',
    standalone: false
})
export class GaugeComponent {

    @Input() min: number = 0;

    @Input() max: number = 1.0;

    @Input() value: number;

    // segmented bar, e.g. fuel: lit segments in green, amber when low, red when (nearly) empty
    get segments(): boolean[] {
        const lit = Math.round(SEGMENTS * this.fraction);
        return Array.from({length: SEGMENTS}, (_, i) => i < lit);
    }

    get level(): string {
        const f = this.fraction;
        return f <= 0.2 ? 'critical' : f <= 0.4 ? 'low' : 'ok';
    }

    private get fraction(): number {
        const range = this.max - this.min;
        const f = range ? ((this.value ?? this.min) - this.min) / range : 0;
        return Math.min(1, Math.max(0, f));
    }
}
