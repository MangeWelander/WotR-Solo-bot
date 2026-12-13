// Starting values. Everything can be adjusted in the "State" tab – the values are approximate
// and should be checked against your own setup.
(function (root) {
  const DATA = {
    nations: {
      sauron: { name: 'Sauron', war: false, step: 1 },
      isengard: { name: 'Isengard', war: false, step: 1 },
      southrons: { name: 'Southrons & Easterlings', war: false, step: 2 },
    },
    fpNations: {
      dwarves: { name: 'Dwarves', war: false },
      elves: { name: 'Elves', war: false },
      gondor: { name: 'Gondor', war: false },
      north: { name: 'The North', war: false },
      rohan: { name: 'Rohan', war: false },
    },
    zones: [
      'Rivendell / Eriador',
      'Misty Mountains / Moria',
      'Lórien / Anduin / Rohan',
      'Emyn Muil / Dead Marshes',
      'Mordor Track',
    ],
    // A front = one Shadow army + a chain of targets (strongholds 2 VP, cities 1 VP).
    // dist = moves left until the army is adjacent to the target (1 = adjacent).
    fronts: [
      {
        id: 'gondor', name: 'Gondor', nation: 'sauron', staging: 'Minas Morgul / Osgiliath',
        army: { reg: 5, elite: 0, leaders: 1 }, dist: 2, siege: false, ti: 0,
        targets: [
          { name: 'Minas Tirith', type: 'stronghold', vp: 2, captured: false, def: { reg: 3, elite: 1, leaders: 1 } },
        ],
      },
      {
        id: 'harad', name: 'South (Harad)', nation: 'southrons', staging: 'Near Harad / Umbar',
        army: { reg: 6, elite: 2, leaders: 0 }, dist: 3, siege: false, ti: 0,
        targets: [
          { name: 'Pelargir', type: 'city', vp: 1, captured: false, def: { reg: 1, elite: 0, leaders: 0 } },
          { name: 'Dol Amroth', type: 'stronghold', vp: 2, captured: false, def: { reg: 3, elite: 0, leaders: 0 } },
        ],
      },
      {
        id: 'rohan', name: 'Rohan', nation: 'isengard', staging: 'Orthanc',
        army: { reg: 4, elite: 1, leaders: 0 }, dist: 2, siege: false, ti: 0,
        targets: [
          { name: "Helm's Deep", type: 'stronghold', vp: 2, captured: false, def: { reg: 1, elite: 0, leaders: 0 } },
          { name: 'Edoras', type: 'city', vp: 1, captured: false, def: { reg: 1, elite: 1, leaders: 0 } },
        ],
      },
      {
        id: 'lorien', name: 'Lórien & Mirkwood', nation: 'sauron', staging: 'Dol Guldur',
        army: { reg: 5, elite: 1, leaders: 1 }, dist: 2, siege: false, ti: 0,
        targets: [
          { name: 'Lórien', type: 'stronghold', vp: 2, captured: false, def: { reg: 1, elite: 2, leaders: 1 } },
          { name: 'Woodland Realm', type: 'stronghold', vp: 2, captured: false, def: { reg: 1, elite: 1, leaders: 1 } },
        ],
      },
      {
        id: 'northeast', name: 'Northeast (Rhûn)', nation: 'southrons', staging: 'North Rhûn / Morannon',
        army: { reg: 2, elite: 2, leaders: 0 }, dist: 3, siege: false, ti: 0,
        targets: [
          { name: 'Dale', type: 'city', vp: 1, captured: false, def: { reg: 1, elite: 0, leaders: 1 } },
          { name: 'Erebor', type: 'stronghold', vp: 2, captured: false, def: { reg: 1, elite: 2, leaders: 1 } },
        ],
      },
      {
        id: 'northwest', name: 'Northwest (Gundabad)', nation: 'sauron', staging: 'Mount Gundabad / Moria',
        army: { reg: 4, elite: 0, leaders: 0 }, dist: 4, siege: false, ti: 0,
        targets: [
          { name: 'Rivendell', type: 'stronghold', vp: 2, captured: false, def: { reg: 0, elite: 2, leaders: 1 } },
          { name: 'The Shire', type: 'city', vp: 1, captured: false, def: { reg: 1, elite: 0, leaders: 0 } },
        ],
      },
    ],
  };
  if (typeof module === 'object' && module.exports) module.exports = DATA;
  else root.WOTR_DATA = DATA;
})(typeof self !== 'undefined' ? self : this);
