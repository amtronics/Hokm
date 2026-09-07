import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
const node = '"' + process.execPath + '"';
export default defineConfig({
 testDir:'./e2e', timeout:90000, expect:{timeout:10000}, fullyParallel:false, workers:2,
 reporter:'list', use:{baseURL:'http://localhost:5173',trace:'retain-on-failure',screenshot:'only-on-failure'},
 webServer:[
  {command:node+' node_modules/tsx/dist/cli.mjs server/index.ts',url:'http://localhost:3001/health',reuseExistingServer:!process.env.CI,timeout:30000},
  {command:node+' node_modules/vite/bin/vite.js --host 127.0.0.1',url:'http://localhost:5173',reuseExistingServer:!process.env.CI,timeout:30000},
 ],
 projects:[
  {name:'desktop-chromium',use:{...devices['Desktop Chrome']}},
  {name:'desktop-firefox',use:{...devices['Desktop Firefox']}},
  {name:'desktop-webkit',use:{...devices['Desktop Safari']}},
  {name:'android-chromium',use:{...devices['Pixel 7'],viewport:{width:360,height:800}}},
  {name:'iphone-webkit',use:{...devices['iPhone 13'],viewport:{width:360,height:800}}},
  ...(existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe') ? [{name:'desktop-edge',use:{...devices['Desktop Edge'],channel:'msedge'}}] : []),
 ],
});
