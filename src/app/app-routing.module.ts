import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';

import { RmsPage } from './rms';
import { ChampionshipPage } from './championship';
import { DriversPage } from './drivers';
import { GhostPage } from './ghost';
import { ProfilesPage } from './profiles';
import { ResultsListPage, ResultsPage } from './results';
import { TracksPage } from './tracks';
import { TuningPage } from './tuning';

const routes: Routes = [
  {
    path: '',
    redirectTo: 'rms/practice',
    pathMatch: 'full'
  },
  {
    path: 'rms/:mode',
    component: RmsPage
  },
  {
    path: 'championship',
    component: ChampionshipPage
  },
  {
    path: 'drivers',
    component: DriversPage
  },
  {
    path: 'ghost',
    component: GhostPage
  },
  {
    path: 'profiles',
    component: ProfilesPage
  },
  {
    path: 'profiles/:key',
    component: ProfilesPage
  },
  {
    path: 'results',
    component: ResultsListPage
  },
  {
    path: 'results/:id',
    component: ResultsPage
  },
  {
    path: 'tracks',
    component: TracksPage
  },
  {
    path: 'tuning',
    component: TuningPage
  },
  {
    path: 'settings',
    loadChildren: () => import('./settings/settings.module').then(m => m.SettingsModule)
  },
  { 
    path: '**', 
    component: RmsPage 
  }
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, { 
      preloadingStrategy: PreloadAllModules,
      useHash: true
    })
  ],
  exports: [RouterModule]
})
export class AppRoutingModule {}
