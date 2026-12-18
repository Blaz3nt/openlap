import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

import { IonicModule } from '@ionic/angular';

import { SharedModule } from '../shared';

import { ProfilesPage } from './profiles.page';

@NgModule({
  declarations: [
    ProfilesPage
  ],
  exports: [
    ProfilesPage
  ],
  imports: [
    CommonModule,
    IonicModule,
    RouterModule,
    SharedModule
  ]
})
export class ProfilesModule {}
