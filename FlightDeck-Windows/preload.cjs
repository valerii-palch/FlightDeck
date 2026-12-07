const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('flightDeckUpdates', {
 request: action => ipcRenderer.invoke('update-application', action),
 onAvailable: callback => ipcRenderer.on('update-available', (_event, version, notes) => callback(version, notes)),
 onStatus: callback => ipcRenderer.on('update-status', (_event, state) => callback(state))
});
contextBridge.exposeInMainWorld('flightDeckAuth', {
 googleSignIn: url => ipcRenderer.invoke('google-sign-in', url)
});
contextBridge.exposeInMainWorld('flightDeckSession', {
 request: (operation, value) => ipcRenderer.invoke('session-store', operation, value)
});

contextBridge.exposeInMainWorld('flightDeckWindow', {
 request: action => ipcRenderer.invoke('window-action', action)
});

contextBridge.exposeInMainWorld('flightDeckWeather', {
 request: (product, ids) => ipcRenderer.invoke('aviation-weather', product, ids),
 copy: text => ipcRenderer.invoke('copy-weather', text)
});
