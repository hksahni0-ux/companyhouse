const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('chBridge', {
  updater: {
    onStatus: (callback) => {
      const listener = (_event, data) => callback(data);
      ipcRenderer.on('updater:status', listener);
      return () => ipcRenderer.removeListener('updater:status', listener);
    },
    download: () => ipcRenderer.invoke('updater:download'),
    quitAndInstall: () => ipcRenderer.invoke('updater:quitAndInstall'),
  },
  auth: {
    getStatus: () => ipcRenderer.invoke('auth:getStatus'),
    loginWithGoogle: () => ipcRenderer.invoke('auth:loginWithGoogle'),
    requestEmailCode: (email) => ipcRenderer.invoke('auth:requestEmailCode', email),
    submitEmailCode: (email, code) => ipcRenderer.invoke('auth:submitEmailCode', email, code),
    logout: () => ipcRenderer.invoke('auth:logout'),
  },
  sync: {
    now: () => ipcRenderer.invoke('sync:now'),
  },
  settings: {
    getLicenseStatus: () => ipcRenderer.invoke('settings:getLicenseStatus'),
    setLicenseKey: (key) => ipcRenderer.invoke('settings:setLicenseKey', key),
    getApiKeyStatus: () => ipcRenderer.invoke('settings:getApiKeyStatus'),
    setApiKey: (key) => ipcRenderer.invoke('settings:setApiKey', key),
    getPlacesStatus: () => ipcRenderer.invoke('settings:getPlacesStatus'),
    setPlacesApiKey: (apiKey) => ipcRenderer.invoke('settings:setPlacesApiKey', apiKey),
    getBranding: () => ipcRenderer.invoke('settings:getBranding'),
    setBrandingName: (name) => ipcRenderer.invoke('settings:setBrandingName', name),
    pickBrandingLogo: () => ipcRenderer.invoke('settings:pickBrandingLogo'),
    clearBrandingLogo: () => ipcRenderer.invoke('settings:clearBrandingLogo'),
    getSmtpConfig: () => ipcRenderer.invoke('settings:getSmtpConfig'),
    setSmtpConfig: (config) => ipcRenderer.invoke('settings:setSmtpConfig', config),
    sendTestEmail: (toAddress) => ipcRenderer.invoke('settings:sendTestEmail', toAddress),
    getOnboardingState: () => ipcRenderer.invoke('settings:getOnboardingState'),
    setOnboardingSeen: (version) => ipcRenderer.invoke('settings:setOnboardingSeen', version),
  },
  templates: {
    list: () => ipcRenderer.invoke('templates:list'),
    create: (tpl) => ipcRenderer.invoke('templates:create', tpl),
    update: (id, patch) => ipcRenderer.invoke('templates:update', id, patch),
    remove: (id) => ipcRenderer.invoke('templates:remove', id),
  },
  campaigns: {
    list: () => ipcRenderer.invoke('campaigns:list'),
    get: (id) => ipcRenderer.invoke('campaigns:get', id),
    create: (campaign) => ipcRenderer.invoke('campaigns:create', campaign),
    createWithContacts: (payload) => ipcRenderer.invoke('campaigns:createWithContacts', payload),
    update: (id, patch) => ipcRenderer.invoke('campaigns:update', id, patch),
    remove: (id) => ipcRenderer.invoke('campaigns:remove', id),
    updateSteps: (id, steps) => ipcRenderer.invoke('campaigns:updateSteps', id, steps),
    addContacts: (id, contacts) => ipcRenderer.invoke('campaigns:addContacts', id, contacts),
    importCsv: (id, contacts) => ipcRenderer.invoke('campaigns:importCsv', id, contacts),
    removeContact: (id, contactId) => ipcRenderer.invoke('campaigns:removeContact', id, contactId),
    setContactStatus: (id, contactId, status) => ipcRenderer.invoke('campaigns:setContactStatus', id, contactId, status),
    checkRepliesNow: () => ipcRenderer.invoke('campaigns:checkRepliesNow'),
    sendReply: (payload) => ipcRenderer.invoke('campaigns:sendReply', payload),
    saveAttachments: (files) => ipcRenderer.invoke('campaigns:saveAttachments', files),
  },
  advancedSearch: (params) => ipcRenderer.invoke('ch:advancedSearch', params),
  getCompanyProfile: (companyNumber) => ipcRenderer.invoke('ch:getCompanyProfile', companyNumber),
  getOfficers: (companyNumber, opts) => ipcRenderer.invoke('ch:getOfficers', companyNumber, opts),
  getFilingHistory: (companyNumber, opts) => ipcRenderer.invoke('ch:getFilingHistory', companyNumber, opts),
  getPSC: (companyNumber, opts) => ipcRenderer.invoke('ch:getPSC', companyNumber, opts),
  getCharges: (companyNumber) => ipcRenderer.invoke('ch:getCharges', companyNumber),
  exportCsv: (defaultName, content) => ipcRenderer.invoke('file:exportCsv', { defaultName, content }),
  getContact: (companyNumber, companyName, locality) =>
    ipcRenderer.invoke('enrich:getContact', { companyNumber, companyName, locality }),
  markContactRevealed: (companyNumber, field) =>
    ipcRenderer.invoke('enrich:markRevealed', companyNumber, field),
  getRevealedContacts: (companyNumbers) => ipcRenderer.invoke('enrich:getRevealed', companyNumbers),
});
