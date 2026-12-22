'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const paths={
 github:'<path fill="currentColor" stroke="none" d="M12 .5a11.8 11.8 0 0 0-3.73 23c.59.1.81-.25.81-.57v-2.22c-3.3.71-4-1.41-4-1.41-.54-1.37-1.32-1.73-1.32-1.73-1.08-.74.08-.72.08-.72 1.19.08 1.82 1.23 1.82 1.23 1.06 1.82 2.78 1.3 3.46.99.11-.76.41-1.29.75-1.59-2.64-.3-5.41-1.32-5.41-5.84 0-1.29.46-2.35 1.22-3.17-.12-.3-.53-1.5.12-3.12 0 0 1-.32 3.25 1.21a11.3 11.3 0 0 1 5.92 0c2.26-1.53 3.26-1.21 3.26-1.21.64 1.62.24 2.82.11 3.12a4.5 4.5 0 0 1 1.22 3.17c0 4.54-2.78 5.54-5.42 5.84.43.37.8 1.08.8 2.18v3.27c0 .32.22.68.82.57A11.8 11.8 0 0 0 12 .5Z"/>',
 down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',left:'m15 6-6 6 6 6',
 branch:'<circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M6 3v12m0 0c0-5 12 0 12-6"/>',
 search:'<circle cx="10.7" cy="10.7" r="7.4"/><path d="m16 16 5 5"/>',
 share:'<circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><circle cx="5.5" cy="12" r="3"/><path d="m8.2 10.5 7-4m-7 7 7 4"/>',
 download:'M12 3v12m-5-5 5 5 5-5M3.5 15v4a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4',
 graph:'<circle cx="12" cy="5" r="2.9"/><circle cx="5" cy="18" r="2.9"/><circle cx="19" cy="18" r="2.9"/><path d="M7.9 18h8.2M6.4 15.4l4.2-7.8m2.8 0 4.2 7.8"/>',
 history:'M3 5v5h5m-5 0a9 9 0 1 1 1 6m8-9v5l3 2',
 people:'<circle cx="9" cy="8" r="3.7"/><path d="M2 20v-1c0-5.8 14-5.8 14 0v1M16 4.5a3.7 3.7 0 0 1 0 7.1m2 3a5 5 0 0 1 4 5"/>',
 compare:'<circle cx="5.5" cy="5" r="2.7"/><circle cx="18.5" cy="19" r="2.7"/><path d="M5.5 8v7a4 4 0 0 0 4 4H12m-3-3 3 3-3 3m9.5-6V9a4 4 0 0 0-4-4H12m3 3-3-3 3-3"/>',
 bars:'M4 20v-7m5.4 7V4m5.2 16V9m5.4 11V6',
 settings:'<path d="m9.6 2-.5 2.3-2 1.2L4.8 5 2.5 9l1.7 1.8v2.4L2.5 15l2.3 4 2.3-.5 2 1.2.5 2.3h4.8l.5-2.3 2-1.2 2.3.5 2.3-4-1.7-1.8v-2.4L21.5 9l-2.3-4-2.3.5-2-1.2-.5-2.3z"/><circle cx="12" cy="12" r="3.4"/>',
 help:'<circle cx="12" cy="12" r="9.4"/><path d="M9 9c.1-3.7 6-3.6 6 0 0 2.4-3 2.1-3 4.3m0 3.6v.1"/>',
 commit:'<circle cx="12" cy="12" r="4.5"/><path d="M1 12h6.5m9 0H23"/>',
 file:'M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 0v6h6M8 12h7m-7 4h5',
 files:'M10 16h9a2 2 0 0 0 2-2V7l-5-5h-6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2ZM15 2v6h6M4 7H3v13a2 2 0 0 0 2 2h10v-2',
 folder:'<path fill="currentColor" fill-opacity=".2" d="M3 6a2 2 0 0 1 2-2h5l2.2 2.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
 tree:'<rect x="3" y="3" width="7" height="6" rx="1"/><rect x="13" y="14" width="8" height="6" rx="1"/><path d="M6.5 9v6a2 2 0 0 0 2 2H13"/>',
 sliders:'<path d="M3 7h9m5 0h4M3 17h4m5 0h9"/><circle cx="14.5" cy="7" r="2.5"/><circle cx="9.5" cy="17" r="2.5"/>',
 plus:'M12 5v14M5 12h14',minus:'M5 12h14',full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',exit:'M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3',
 fit:'<path d="M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3"/><circle cx="12" cy="12" r="3"/>',
 prev:'<path fill="currentColor" d="M19 5 8.3 12 19 19zM5 5v14"/>',next:'<path fill="currentColor" d="m5 5 10.7 7L5 19zM19 5v14"/>',
 play:'<path fill="currentColor" d="M6.5 4.7Q6.5 3 8 4l12 7q1.5 1 0 2L8 20q-1.5 1-1.5-.7Z"/>',pause:'<path d="M8.3 5v14m7.4-14v14" stroke-width="4.5"/>',
 flag:'M5 22V4c4-4 9 4 15 0v11c-6 4-11-4-15 0',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
 copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>',
 sparkle:'<path d="M10 4c1.4 7 2 7.6 9 9-7 1.4-7.6 2-9 9-1.4-7-2-7.6-9-9 7-1.4 7.6-2 9-9ZM19 1v6m-3-3h6"/>',
 close:'M6 6l12 12M6 18 18 6',check:'m5 12 4.5 4.5L20 6',movie:'M3 10h18v9q0 2-2 2H5q-2 0-2-2zM3 10 2 6l18-4 1 4zM7 5l3 3m3-4 3 3',
 image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.4"/><path d="m4 19 6-6 2 2 4-5 5 5"/>',
 lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>',
 code:'<path d="m8 9-4 3 4 3m8-6 4 3-4 3m-3-9-2 12"/>',
 logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9"/>',
 external:'<path d="M14 3h7v7m0-7L10 14m-2-7H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
 globe:'<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5a14 14 0 0 1 0 19m0-19a14 14 0 0 0 0 19"/>',
 refresh:'<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8m0-5v5h-5"/>'
};
function icon(name,size=18){
  const body=paths[name];
  return '<svg width="'+size+'" height="'+size+'" class="ic ic-'+name+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(body.startsWith('<')?body:'<path d="'+body+'"/>')+'</svg>';
}
$$('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
