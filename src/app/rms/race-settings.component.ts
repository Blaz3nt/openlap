import { AfterViewInit, Component, Input, OnInit, ViewChild } from '@angular/core';

import { AbstractControl, AbstractControlOptions, FormBuilder, FormControl, FormGroup } from '@angular/forms';

import { IonInput, IonSelect, IonToggle, ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { combineLatest, firstValueFrom } from 'rxjs';

import { AppSettings, Driver, RaceOptions, Tracks } from '../app-settings';
import { getDriverCode } from '../drivers/driver-code';
import { addTrack, getCurrentTrack } from '../tracks/tracks';
import { I18nAlertService, LoggingService } from '../services';

const NEW_DRIVER = '__new_driver__';  // ion-select value for "New driver…"
const NEW_TRACK = '__new_track__';  // ion-select value for "New track…"

const MAX_DRIVERS = 6;  // cars 7 and 8 are Autonomous Car and Pace Car

function formatTime(milliseconds: number) {
  const h = Math.floor(milliseconds / 3600000);
  const m = Math.floor(milliseconds / 60000 % 60);
  const s = ("" + h).padStart(1, '0') + ':' + ("" + m).padStart(2, '0');
  return s;
}

function parseTime(s: string) {
  const [h, m] = s.split(':');
  const time = (parseInt(h) * 3600 + parseInt(m) * 60) * 1000;
  return time;
}

function timeRequired(control: AbstractControl): {[key: string]: any} {
  if (!control.value || !parseTime(control.value)) {
    return {'required': true};
  } else {
    return null;
  }
}

function lapsOrTimeRequired(group: FormGroup): {[key: string]: any} {
  const laps = parseInt(group.get('laps').value);
  if (laps && laps > 0) {
    return null;
  }
  if (!timeRequired(group.get('time'))) {
    return null;
  }
  return {'required': true};
}

function createQualifyingForm(fb: FormBuilder, params: Record<string, any>) {
  return fb.group({
    time: new FormControl(formatTime(params['time'] || 300000), timeRequired),
    pause: new FormControl({
      value: params['pause'] || false,
      disabled: !params['time']
    }),
    stopfin: new FormControl(params['stopfin'] || false),
    drivers: new FormControl(params['drivers'] || ''),
    auto: new FormControl(params['auto'] || false),
    pace: new FormControl(params['pace'] || false)
  });
}

function createRaceForm(fb: FormBuilder, params: Record<string, any>) {
  return fb.group({
    laps: new FormControl(params['laps'] || '0'),
    time: new FormControl(formatTime(params['time'] || 0)),
    pause: new FormControl({
      value: !!params['pause'],
      disabled: !params['time']
    }),
    slotmode: new FormControl({
      value: !!params['slotmode'],
      disabled: !params['laps']
    }),
    stopfin: new FormControl(params['stopfin'] || false),
    drivers: new FormControl(params['drivers'] || ''),
    auto: new FormControl(params['auto'] || false),
    pace: new FormControl(params['pace'] || false),
    grid: new FormControl(params['grid'] || '')
  }, {
    validators: lapsOrTimeRequired
  } as AbstractControlOptions);
}

@Component({
    templateUrl: 'race-settings.component.html',
    standalone: false
})
export class RaceSettingsComponent implements AfterViewInit, OnInit {

  @Input() mode: 'practice' | 'qualifying' | 'race';
  @Input() laps: number;
  @Input() time: number;
  @Input() pause: boolean;
  @Input() slotmode: boolean;
  @Input() stopfin: boolean;
  @Input() drivers: number;
  @Input() auto: boolean;
  @Input() pace: boolean;
  @Input() grid: '' | 'qualifying' | 'reverse';

  form: FormGroup;

  @ViewChild('time') timeInput: IonInput;

  @ViewChild('laps') lapsInput: IonInput;

  @ViewChild('pause', { static: true }) pauseToggle: IonToggle;

  @ViewChild('slotmode') slotmodeToggle: IonToggle;

  readonly newDriver = NEW_DRIVER;
  readonly newTrack = NEW_TRACK;

  // who's driving which car; null until loaded
  driverList: Driver[] = null;

  // known driver names: current car names plus everyone in the championship
  roster: string[] = [];

  private driversChanged = false;

  // tracks, for choosing which track records are saved to; null until loaded
  tracks: Tracks = null;

  private tracksChanged = false;

  constructor(
    private fb: FormBuilder,
    private mod: ModalController,
    private settings: AppSettings,
    private alert: I18nAlertService,
    private logger: LoggingService,
    private translate: TranslateService)
  {}

  ngOnInit() {
    if (this.mode == 'race') {
      this.form = createRaceForm(this.fb, this);
    } else if (this.mode == 'practice') {
      // no race options to set; "drivers" stays empty so all six cars are listed
      this.form = this.fb.group({drivers: new FormControl('')});
    } else {
      this.form = createQualifyingForm(this.fb, this);
    }
    this.loadDrivers().catch(error => {
      this.logger.error('Error loading drivers', error);
    });
    firstValueFrom(this.settings.getTracks()).then(tracks => {
      this.tracks = tracks;
    }).catch(error => {
      this.logger.error('Error loading tracks', error);
    });
  }

  get currentTrack() {
    return this.tracks ? getCurrentTrack(this.tracks) : undefined;
  }

  onChangeTrack(event) {
    const value: string = event.detail.value;
    const select: IonSelect = event.target;
    if (value == NEW_TRACK) {
      select.value = this.tracks.current || '';  // in case the prompt is cancelled
      this.promptNewTrack();
    } else if ((value || '') != (this.tracks.current || '')) {
      this.tracks = Object.assign(new Tracks(), this.tracks, {current: value || undefined});
      this.tracksChanged = true;
    }
  }

  private async promptNewTrack() {
    const placeholder = await firstValueFrom(this.translate.get('Track name'));
    return this.alert.show({
      header: 'New track',
      inputs: [{name: 'name', type: 'text', placeholder: placeholder}],
      buttons: [{
        text: 'Cancel',
        role: 'cancel'
      }, {
        text: 'OK',
        handler: data => {
          const name = (data?.name || '').trim();
          if (name) {
            this.tracks = addTrack(this.tracks, name);
            this.tracksChanged = true;
          }
        }
      }]
    });
  }

  get cars() {
    const n = parseInt(this.form.get('drivers').value) || MAX_DRIVERS;
    return this.driverList ? this.driverList.slice(0, n).map((driver, id) => ({driver, id})) : [];
  }

  trackCar(_: number, car: {id: number}) {
    return car.id;
  }

  onChangeDriver(id: number, event) {
    const value: string = event.detail.value;
    const select: IonSelect = event.target;
    if (value == NEW_DRIVER) {
      select.value = this.driverList[id].name || '';  // in case the prompt is cancelled
      this.promptNewDriver(id);
    } else if ((value || '') != (this.driverList[id].name || '')) {
      this.assignDriver(id, value);
    }
  }

  private async promptNewDriver(id: number) {
    const placeholder = await firstValueFrom(this.translate.get('Name'));
    return this.alert.show({
      header: 'New driver',
      inputs: [{name: 'name', type: 'text', placeholder: placeholder}],
      buttons: [{
        text: 'Cancel',
        role: 'cancel'
      }, {
        text: 'OK',
        handler: data => {
          const name = (data?.name || '').trim();
          if (name) {
            this.assignDriver(id, name);
          }
        }
      }]
    });
  }

  // Put a driver in a car. If they are already in another car, the two swap.
  private assignDriver(id: number, name: string) {
    const drivers = this.driverList.map(d => Object.assign({}, d));
    const key = (name || '').trim().toLowerCase();
    const other = key ? drivers.findIndex((d, i) => i != id && (d.name || '').trim().toLowerCase() == key) : -1;
    if (other != -1) {
      drivers[other].name = drivers[id].name;
    }
    drivers[id].name = name || undefined;
    // recompute codes for the changed cars, keeping all codes unique; clear their old
    // codes first, so a swapped driver can keep their code (e.g. MAX moving cars)
    const changed = other != -1 ? [id, other] : [id];
    for (const i of changed) {
      drivers[i].code = undefined;
    }
    for (const i of changed) {
      drivers[i].code = getDriverCode(drivers[i].name, drivers.filter((_, j) => j != i).map(d => d.code));
    }
    this.driverList = drivers;
    this.addToRoster(name);
    this.driversChanged = true;
  }

  private addToRoster(name: string) {
    name = (name || '').trim();
    if (name && !this.roster.some(n => n.toLowerCase() == name.toLowerCase())) {
      this.roster = [...this.roster, name].sort((a, b) => a.localeCompare(b));
    }
  }

  private async loadDrivers() {
    const [drivers, championships, history] = await firstValueFrom(combineLatest([
      this.settings.getDrivers(),
      this.settings.getChampionships(),
      this.settings.getHistory()
    ]));
    // unnamed cars are recorded in the championship as "Driver N"; don't offer those as people
    const placeholders: string[] = await Promise.all(drivers.map((_, i) => {
      return firstValueFrom(this.translate.get('Driver {{number}}', {number: i + 1}));
    }));
    const unnamed = new Set(placeholders.map(s => s.toLowerCase()));
    const names = drivers.slice(0, MAX_DRIVERS).map(d => d.name);  // not Autonomous/Pace Car
    for (const championship of championships.championships) {
      for (const round of championship.rounds) {
        names.push(...round.results.map(r => r.name));
      }
    }
    for (const session of history.sessions) {
      names.push(...session.results.filter(r => r.id < MAX_DRIVERS).map(r => r.name));
    }
    this.driverList = drivers;
    this.roster = [];
    for (const name of names) {
      if (name && !unnamed.has(name.trim().toLowerCase())) {
        this.addToRoster(name);
      }
    }
  }

  ngAfterViewInit() {
    // see https://github.com/driftyco/ionic/issues/9041
    if (this.pauseToggle) {
      this.pauseToggle.disabled = this.form.get('pause').disabled;
    }
    if (this.slotmodeToggle) {
      this.slotmodeToggle.disabled = this.form.get('slotmode').disabled;
    }
  }

  onTimeInput(event) {
    const value = event.target!.value;
    // Remove non alphanumeric characters
    const filteredValue: string = value
    .replace(/[^0-9]+/g, '')
    .replace(/^0+/, '');
    const minutes = filteredValue
      .substring(filteredValue.length - 2)
      .padStart(2, '0');
    const hours = filteredValue
      .substring(0, filteredValue.length - 2)
      .padStart(1, '0');
    const finalValue = hours + ':' + minutes;
    this.timeInput.value = finalValue;
    this.form.get("time").setValue(finalValue);
  }

  onChangeTime(event) {
    const time = parseTime(event.detail.value);
    this.timeInput.value = formatTime(time);
    if (time != 0) {
      this.form.get('pause').enable();
    } else {
      this.form.get('pause').disable();
    }
    if (this.pauseToggle) {
      this.pauseToggle.disabled = this.form.get('pause').disabled;
    }
    this.timeInput.getInputElement().then(e => e.blur());
  }

  onLapsInput(event) {
    const value = event.target!.value;
    const filteredValue = value.replace(/[^0-9]+/g, '').replace(/^0+/, '') || "0";
    this.lapsInput.value = filteredValue;
    this.form.get("laps").setValue(filteredValue);
  }

  onChangeLaps(event) {
    if (parseInt(event.detail.value || '0') > 0) {
      this.form.get('slotmode').enable();
    } else {
      this.form.get('slotmode').disable();
    }
    if (this.slotmodeToggle) {
      this.slotmodeToggle.disabled = this.form.get('slotmode').disabled;
    }
    this.lapsInput.getInputElement().then(e => e.blur());
  }

  async onSubmit(options) {
    if (this.tracksChanged) {
      try {
        await this.settings.setTracks(this.tracks);
      } catch (error) {
        this.logger.error('Error saving tracks', error);
      }
    }
    if (this.driversChanged) {
      try {
        await this.settings.setDrivers(this.driverList);
      } catch (error) {
        this.logger.error('Error saving drivers', error);
      }
    }
    if (this.mode == 'practice') {
      // free practice has fixed options; only the track and drivers were set here
      this.mod.dismiss(new RaceOptions('practice'));
      return;
    }
    this.mod.dismiss(Object.assign(new RaceOptions(this.mode), {
      laps: parseInt(options.laps || '0'),
      time: parseTime(options.time || '0:00'),
      pause: options.pause,
      drivers: options.drivers ? parseInt(options.drivers) : undefined,
      auto: options.auto,
      pace: options.pace,
      slotmode: options.slotmode,
      stopfin: options.stopfin,
      grid: this.mode == 'race' ? (options.grid || '') : ''
    }));
  }

  onCancel() {
    this.mod.dismiss();
  }
}
