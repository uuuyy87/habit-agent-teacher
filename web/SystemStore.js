const _systemStore=Pinia.defineStore( "_SystemStore" , ()=>{
  const object = Vue.ref({})
  //start_event _setStore
   function _setStore (key,value) {
     object.value[key] = value ;
  }
  //end_event _setStore
  //start_event _getStore
   function _getStore (key) {
    return object.value[key];
  }
  //end_event _getStore
  //start_event _getAllStore
   function _getAllStore () {
    return object.value;
  }
  //end_event _getAllStore
  //start_event _removeStore
   function _removeStore (key,value) {
    delete object.value[key]
  }
  //end_event _removeStore
  //start_event _clearStore
   function _clearStore () {
    Object.keys(object.value).forEach(key=>{
    		 delete object.value[key]
    	})
  }
  //end_event _clearStore
  return {_setStore,_getStore,_removeStore,_clearStore,_getAllStore,object};
})