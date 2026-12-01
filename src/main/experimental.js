import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

const product = "Ace's CFB Toolkit Focused Preview";
// Test runs can choose a separate parent folder. Always use the dedicated
// child profile so a supplied parent cannot become the app's settings folder.
const parent = process.env.CFB_TOOLKIT_PREVIEW_DATA_ROOT || app.getPath('appData');
const profile = path.resolve(parent, 'aces-cfb-toolkit-focused-preview');
fs.mkdirSync(profile, { recursive: true });
app.setName(product);
app.setAppUserModelId('com.artvstheworld.cfbtoolkit.focusedpreview');
app.setPath('userData', profile);
app.setPath('sessionData', profile);
app.setAppLogsPath(path.join(profile, 'logs'));
await import('./main.js');
