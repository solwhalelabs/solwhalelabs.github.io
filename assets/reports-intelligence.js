(function(){
  "use strict";
  document.querySelectorAll("[data-tabs]").forEach(function(root){
    var list=root.querySelector('[role="tablist"]');
    var tabs=Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
    var panels=Array.prototype.slice.call(root.querySelectorAll('[role="tabpanel"]'));
    function select(index,focus){
      tabs.forEach(function(tab,i){
        var active=i===index;
        tab.setAttribute("aria-selected",active?"true":"false");
        tab.tabIndex=active?0:-1;
        panels[i].hidden=!active;
      });
      if(focus) tabs[index].focus();
    }
    tabs.forEach(function(tab,i){
      tab.addEventListener("click",function(){select(i,false);});
      tab.addEventListener("keydown",function(e){
        var next=null;
        if(e.key==="ArrowRight") next=(i+1)%tabs.length;
        if(e.key==="ArrowLeft") next=(i-1+tabs.length)%tabs.length;
        if(e.key==="Home") next=0;
        if(e.key==="End") next=tabs.length-1;
        if(next!==null){e.preventDefault();select(next,true);}
      });
    });
    list.hidden=false;
    root.classList.add("is-ready");
    select(0,false);
  });
})();
