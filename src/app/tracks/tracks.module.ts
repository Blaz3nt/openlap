import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';

import { IonicModule } from '@ionic/angular';

import { SharedModule } from '../shared';

import { TracksPage } from './tracks.page';

@NgModule({
  declarations: [
    TracksPage
  ],
  exports: [
    TracksPage
  ],
  imports: [
    CommonModule,
    IonicModule,
    SharedModule
  ]
})
export class TracksModule {}
