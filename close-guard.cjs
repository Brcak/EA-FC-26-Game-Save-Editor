'use strict';
// Electron's will-prevent-unload event has inverted semantics:
// preventDefault() overrides the renderer's veto and permits closing.
function confirmClose(event,dialog,win){
 const choice=dialog.showMessageBoxSync(win,{type:'warning',title:'Unsaved changes',message:'Close FC Save Editor?',detail:'Changes not exported to a save copy will be lost. Your original save and previously exported copies are safe.',buttons:['Keep editing','Discard and close'],defaultId:0,cancelId:0,noLink:true});
 if(choice===1)event.preventDefault();
}
module.exports={confirmClose};
