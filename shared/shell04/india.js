const markers=document.querySelector('#markers');
document.addEventListener('wildfire:firms-observations',({detail})=>{
  markers.replaceChildren(...detail.features.map(f=>{
    const [x,y]=f.geometry.coordinates;
    const point=document.createElementNS(markers.namespaceURI,'circle');
    point.setAttribute('cx',600*(x-68.1)/29.4);
    point.setAttribute('cy',300*(37.1-y)/30.4);
    point.setAttribute('r',7);
    point.setAttribute('fill','#ffbd69');
    return point;
  }));
});
document.dispatchEvent(new CustomEvent('wildfire:scene',{detail:{countryCode:'IN',date:'2025-01-01',bounds:[68.1,6.7,97.5,37.1]}}));
document.querySelector('#firms-load').click();
