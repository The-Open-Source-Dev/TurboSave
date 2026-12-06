// SPDX-License-Identifier: GPL-3.0-only
const {build}=require('../package.json');

module.exports={
  ...build,
  appId:build.appId+'.selftest',
  productName:'TurboSave Desktop Self Test',
  directories:{...build.directories,output:'artifacts/windows-self-test'},
  extraMetadata:{name:'turbosave-desktop-self-test',turbosavePackagedSelfTests:true},
  files:build.files.filter(pattern=>pattern!=='!src/*-selftest.mjs'),
  win:{...build.win,executableName:'TurboSave Desktop'},
  nsis:{...build.nsis,createDesktopShortcut:false,createStartMenuShortcut:false},
};
