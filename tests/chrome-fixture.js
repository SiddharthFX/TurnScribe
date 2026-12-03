'use strict';
// The fixture exercises real DOM observation and IndexedDB. Chrome's tab and
// runtime boundaries use synthetic meeting identities. No Google account needed.
const fixture = (() => {
  const listeners=[], ext='turnscribe-test', popup='chrome-extension://turnscribe-test/popup.html';
  const active={id:10,doc:'fixture-document-a',room:'aaa-bbbb-ccc'};
  const meetURL=()=> 'https://meet.google.com/' + active.room;
  const original = TurnScribe.roomCode;
  TurnScribe.roomCode = url => original(url === location.href ? meetURL() : url);
  function send(message,sender) {
    return new Promise((resolve,reject) => {
      for(const listen of listeners) {
        if(listen(message,sender,resolve) === true) return;
      }
      reject(Error('No fixture receiver'));
    });
  }
  const fromMeet = (fields={})=>({id:ext,frameId:0,tab:{id:active.id},documentId:active.doc,url:meetURL(),...fields});
  const fromPopup = {id:ext,url:popup};
  const event = {addListener() {}};
  const api={
    runtime:{id:ext,getURL:()=>popup,onMessage:{addListener(fn){listeners.push(fn);}},
      onInstalled:event,onStartup:event,sendMessage:msg=>send(msg,fromMeet())},
    alarms:{onAlarm:event},
    tabs:{sendMessage:(id,msg,opts)=>{
      if(id!==active.id || opts?.documentId && opts.documentId!==active.doc) return Promise.reject(Error('Tab closed'));
      return send(msg,fromPopup);
    }}
  };
  Object.assign(window.chrome || (window.chrome={}),api);
  window.importScripts=()=>{}; // Both production scripts are loaded by browser.html.
  const ui=(type,id)=>send({to:'capture',type,room:active.room,id},fromPopup);
  const archive=(type,id)=>send({to:'drafts',type,id},fromPopup);
  return {active,send,fromMeet,fromPopup,ui,archive};
})();
