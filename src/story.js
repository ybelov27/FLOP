export const chapters = [
  {
    title: 'Off the menu', location: 'Fin & Son', time:'12:04 PM',
    line: 'Finn grew up in the tank at Fin & Son. The new chef thought he was the special. Finn only read the last two words.',
    ticket:'1 × SALMON   /   TO GO', mission: 'Get to the delivery cart!',
    finish: 'Special delivery', outro:'Finn landed in the express cart. The chef reported a missing lunch. The cart reported a missing brake.',
    goal: 'DELIVERY', par: 38,
    // Material, lateral offset, forward distance, height, width, depth, event
    layout:[
      ['board',0,0,0,7.5,6.5],
      ['sushi',0,6.8,0,6,5.1,'crash'],
      ['board',-2,13.5,.45,6,5,'gold'],
      ['pan',1.2,20,0,5.5,5.5,'crash'],
      ['sink',0,30,.6,6,5],
      ['board',2.7,37,1,5.2,5,'knife'],
      ['sushi',-1,43.5,.35,5.5,5,'gold'],
      ['pan',-3.3,51,.2,5,5,'crash'],
      ['board',1,61,1,6.5,5,'knife'],
      ['sink',2.6,68,.5,5.7,5],
      ['sushi',-.8,75,.9,5.2,4.6,'crash'],
      ['board',-3.1,82,.25,5,5,'gold'],
      ['pan',1.2,88,.4,5,5],
      ['board',0,99,.4,7,6,'end']
    ],
    remarks:{1:'THAT WAS TABLE SIX.',3:'HOT PAN! Extra launch power.',4:'Dodge the cleaver. Aim for the board’s edge.',5:'Not on the chopping block.',9:'Five stars for speed.'}
  },
  {
    title: 'Market mayhem', location:'Porto Limone',time:'12:09 PM',
    line:'The cart flew off the bridge. Below, a fruit merchant made the mistake of shouting “Fresh fish!”',
    ticket: 'MARKET ALERT   /   LOOSE FISH', mission:'Bounce to the harbor ferry!',
    finish:'Ferry enough',outro:'Finn paid for the ferry with a stolen lemon. The captain accepted. It was a very good lemon.',
    goal:'FERRY', par:44,
    layout:[
      ['crate',0,0,0,7,6],
      ['raft',-2,7,0,5.2,5,'move'],
      ['crate',2,13,.8,5,5,'gold'],
      ['awning',3.5,20,.7,5,5,'crash'],
      ['raft',-.8,31,0,5,5,'move'],
      ['sink',-3,38,.8,5,5],
      ['crate',.2,45,1,5,5,'melon'],
      ['awning',3.5,52,.55,4.6,4.6,'gold'],
      ['crate',-2,61,1.4,5,4.8,'crash'],
      ['raft',-2,68,0,5,5,'move'],
      ['sink',1.7,74,.6,5.2,5],
      ['crate',3.4,81,1.4,5,4.4,'melon'],
      ['raft',0,88,.1,5,4.6,'gold'],
      ['awning',-3,95,.8,5.5,5],
      ['dock',0,106,.5,7,6,'end']
    ],
    remarks:{1:'Fruit floats. Fish pay full fare.',3:'Awning approved for takeoff.',5:'Time your jump between rolling melons.',6:'Melon on the loose!',10:'Next stop, the ferry.'}
  },
  {
    title:'Pier pressure',location:'Sunset Bay',time:'6:46 PM',
    line:'One pier between Finn and freedom. A flock of gulls between Finn and the pier. And a familiar white hat.',
    ticket:'ONE WAY   /   OPEN OCEAN', mission:'Beat the chef to open water!',
    finish:'Off the hook',outro:'The chef tried one last cast. Finn pulled. Tonight’s special at Fin & Son is now a salad.',
    goal:'OCEAN', par:48,
    layout:[
      ['dock',0,0,.1,7,6],
      ['sand',2,7,.25,5,5,'gull'],
      ['float',-2,13.5,.1,5,5,'gold'],
      ['raft',-1,24,.2,4.8,5,'move'],
      ['dock',3.3,30,1,5,4.8,'crash'],
      ['sink',1,37,.5,5,5],
      ['raft',-2,44,.2,4.5,4.5,'move'],
      ['sand',-3.4,51,.5,5,5,'gull'],
      ['float',1.3,57,.35,4.8,5,'gold'],
      ['dock',3,68,1.4,5,5,'gull'],
      ['sink',.4,75,.5,5,5],
      ['raft',-2.4,82,0,4.2,5,'move'],
      ['dock',1,89,.8,4.7,4.8,'gull'],
      ['float',3.4,96,.3,4.6,4.6,'gold'],
      ['sand',0,107,0,7,6,'end']
    ],
    remarks:{1:'The gulls have unionized.',3:'Keep your fins inside the raft.',5:'Still alive. Still delicious.',9:'No feeding the birds!',10:'You can smell the sea.'}
  }
]
export function route(chapter){
  return chapters[chapter].layout.map(([kind,x,s,y,w,d,event],i)=>({
    kind,x,s,y,w,d,event,i,boost:['pan','awning','float'].includes(kind),save:kind==='sink'
  }))
}
