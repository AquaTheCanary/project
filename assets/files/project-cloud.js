// Shared account-scoped cloud project storage and community-copy API.
(function(){
  "use strict";
  const API_ORIGIN = "https://interactive-studio.convexllc.workers.dev";
  async function user(){
    if(!window.studioAuth)throw new Error("Account service is unavailable. Refresh and sign in again.");
    const active=await window.studioAuth.currentUser();
    if(!active)throw new Error("Sign in to save projects to your account.");
    return active;
  }
  async function api(path, options={}){
    const active=await user();
    const token=await active.getIdToken();
    const response=await fetch(API_ORIGIN+path,{
      method:options.method||"GET",
      headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},
      ...(options.body===undefined?{}:{body:JSON.stringify(options.body)})
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"The Project cloud service could not complete the request.");
    return data;
  }
  window.projectCloud={
    async save(id,type,title,content,metadata={}){
      if(!["canvas","ready","present"].includes(type))throw new Error("This product is not yet connected to central project storage.");
      const result=await api("/api/v1/projects",{method:"POST",body:{id:String(id),type,title:String(title||"Untitled project").slice(0,160),content,metadata}});
      return result.project;
    },
    async load(id){
      const result=await api("/api/v1/projects/"+encodeURIComponent(String(id)));
      return result.project||null;
    },
    async list(type){
      const query=type?"?type="+encodeURIComponent(type):"";
      const result=await api("/api/v1/projects"+query);
      return Array.isArray(result.projects)?result.projects:[];
    },
    async remove(id){
      return api("/api/v1/projects/"+encodeURIComponent(String(id)),{method:"DELETE"});
    },
    async shareCopy(type,title,content,description){
      const active=await user();
      const copy={copyOwnerUid:active.uid,ownerName:active.displayName||"Project creator",product:type,title:String(title||"Untitled project").slice(0,160),description:String(description||"").slice(0,500),content,visibility:"public",createdAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()};
      const ref=firebase.firestore().collection("communityDesigns").doc();
      await ref.set(copy);
      return ref.id;
    },
    async publicCopy(id){
      const snap=await firebase.firestore().collection("communityDesigns").doc(String(id)).get();
      return snap.exists&&snap.data().visibility==="public"?{id:snap.id,...snap.data()}:null;
    }
  };
})();
