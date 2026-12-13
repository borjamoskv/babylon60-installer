const paths = {
  star: 'M12 2C11 9 9 11 2 12c7 1 9 3 10 10 1-7 3-9 10-10-7-1-9-3-10-10ZM19 2v5m-2.5-2.5h5',
  save: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  arrow: 'M3 12h17m-6-6 6 6-6 6',
  check: 'M8 12l3 3 5-6M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  copy: 'M8 8h12v13H8zM4 16V3h12',
  home: 'M3 11 12 3l9 8v10h-6v-7H9v7H3z',
  book: 'M5 19V5q0-2 2-2h12v18H7q-2 0-2-2t2-2h12M9 8h6m-6 4h4',
  tools: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 17h6m-3-3v6'
}
export function icons() {
  for (const tag of document.querySelectorAll('i[data-icon]')) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const path = document.createElementNS(svg.namespaceURI, 'path')
    svg.setAttribute('viewBox','0 0 24 24')
    svg.setAttribute('aria-hidden','true')
    for (const [k,v] of Object.entries({d:paths[tag.dataset.icon], fill:'none', stroke:'currentColor',
      'stroke-width':1.8, 'stroke-linecap':'round', 'stroke-linejoin':'round'})) path.setAttribute(k,v)
    svg.append(path)
    tag.replaceWith(svg)
  }
}

// The 64 rays around the ziggurat are derived from the first ledger entry.
export function seal(canvas, hash) {
  const c = canvas.getContext('2d')
  if (!c) return
  const line = (x,y,x2,y2,color,width=2) => {
    c.beginPath()
    c.strokeStyle = color
    c.lineWidth = width
    c.moveTo(x,y)
    c.lineTo(x2,y2)
    c.stroke()
  }
  c.translate(500,312)
  for (let i=0;i<6;i++) {
    c.beginPath()
    c.arc(0,0,162+i*49,Math.PI,2*Math.PI)
    c.strokeStyle='#e2c29c32'
    c.stroke()
  }
  for (let i=0;i<64;i++) {
    const angle=Math.PI*i/63, x=Math.cos(angle), y=-Math.sin(angle)
    const r=222+parseInt(hash[i],16)*4
    line(x*179,y*179,x*r,y*r,i%5?'#ffa36e':'#ffe6b0',3)
  }
  for (const sign of [-1,1]) {
    for(let i=0;i<3;i++) {
      const x=sign*(304+62*i), y=-118+39*i
      line(x-8,y,x+8,y,'#ebb991')
      line(x,y-8,x,y+8,'#ebb991')
    }
    for (let i=0;i<7;i++) line(sign*(155+i*11),i*6,sign*500,i*6,'#ebc19578',1.8)
  }
  c.fillStyle='#ff905b'
  c.beginPath()
  c.arc(0,-110,27,0,2*Math.PI)
  c.fill()
  for (let i=0;i<3;i++) {
    const w=48+30*i, y=-61+36*i
    c.beginPath()
    c.moveTo(-w,y)
    c.lineTo(w,y)
    c.lineTo(w+11,y+23)
    c.lineTo(-w-11,y+23)
    c.fillStyle=['#ffe2ac','#ffc48e','#fa936a'][i]
    c.fill()
  }
}
