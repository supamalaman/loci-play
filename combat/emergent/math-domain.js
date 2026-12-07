/* Source-aware math domain for the first playable lesson. Relationships here
 * describe definitions, graph structure, or the scope of a cited theorem. They
 * are learning data; the combat kernel never dispatches effects from these edges. */
(function(root,factory){
  if(typeof module==="object"&&module.exports)module.exports=factory();
  else root.EmergentMathDomain=factory();
})(typeof self!=="undefined"?self:this,function(){
  "use strict";
  const source={
    repository:"https://github.com/openai/math",
    commit:"fd4aeeb2ee4fc729c18d98444fed42fd0529eeeb",
    capturedAt:"2026-10-07",
    family:"181",
    familyTitle:"The Erdős–Gallai cycle-decomposition conjecture",
    manuscript:"A linear cycle-and-edge decomposition of every graph",
    leanScope:"lean/docs/181.md",
    formalization:"lean/OAI/Combinatorics/CycleDecomposition/Main.lean",
    declaration:"OAI.ErdosGallai.erdos_gallai",
    status:"lean-scope-documented",
    note:"The pinned repository documents this theorem's Lean formalization scope. This game lesson is an illustration, not an independent check of the proof build."
  };
  const source379={
    repository:"https://github.com/openai/math",
    commit:"3344da59991ed94f9ba711217b29c1d760badfa6",
    capturedAt:"2026-11-25",
    family:"379",
    familyTitle:"Valiant's hierarchy, VF ⊊ VBP ⊊ VP ⊊ VNP over every field",
    manuscript:"Paths, trees and grids separate Valiant's hierarchy",
    leanScope:"lean/docs/379.md",
    status:"lean-scope-documented",
    review:"unchecked",
    note:"Loci's illustration, not an independent check of the theorem. The grid bound stays unformalized, and no route count stands in for the proof."
  };
  const source380={
    repository:"https://github.com/openai/math",
    commit:"3344da59991ed94f9ba711217b29c1d760badfa6",
    capturedAt:"2026-11-25",
    family:"380",
    familyTitle:"The polynomial Hirsch conjecture disproved; strongly polynomial linear programming",
    manuscript:"Superpolynomial graph diameter of simple polytopes; Strongly polynomial linear programming",
    leanScope:"lean/docs/380.md",
    status:"lean-scope-documented",
    review:"unchecked",
    note:"Loci's illustration, not an independent check of either manuscript. A nine-cell snake is not a polytope; it only shows how walls can make close cells far apart on foot."
  };
  const concepts={
    graph:{name:"Graph",definition:"A graph is a pair G = (V, E): vertices V and edges E describing which pairs are connected.",level:"foundation"},
    path:{name:"Path",definition:"A path is a sequence of vertices joined by consecutive edges. Reachability asks whether at least one path exists.",level:"foundation"},
    connectivity:{name:"Connectivity",definition:"Two vertices are connected when at least one path joins them.",level:"foundation"},
    edgeRemoval:{name:"Edge removal",definition:"Removing an edge makes it unavailable to paths and to transport in this arena.",level:"core"},
    graphEdge:{name:"Graph edge",definition:"An available arena connection; its conductance and permeability set how much passive transport it permits.",level:"foundation"},
    availablePath:{name:"Available path",definition:"A route made only of connections with positive effective permeability.",level:"core"},
    fieldTransport:{name:"Field transport",definition:"The arena's solver moves quantity along available connections; it does not teleport quantity across disconnected cells.",level:"core"},
    cyclePieces:{name:"Cycle and single-edge pieces",definition:"The allowed pieces in the cited edge-partition theorem.",level:"advanced",source:"family181"},
    boundary:{name:"Boundary operator",definition:"This game action sets a chosen connection's permeability; it changes the arena graph for both transport and reachability.",level:"game-mechanism"},
    cycle:{name:"Cycle",definition:"A cycle is a closed path with no repeated vertices except its start/end. It creates an alternate route around each one of its edges.",level:"core"},
    bridge:{name:"Bridge",definition:"A bridge is an edge whose removal increases the number of connected components.",level:"core"},
    cut:{name:"Edge cut",definition:"An edge cut is a set of edges whose removal disconnects vertices that were previously connected.",level:"advanced"},
    cycleDecomposition:{name:"Cycle decomposition",definition:"Partition a graph's edges into edge-disjoint simple cycles and single edges.",level:"advanced",source:"family181"},
    pathShape:{name:"Path shape",definition:"Cells in a row, joined end to end: one route runs between any two of them.",level:"foundation"},
    treeShape:{name:"Tree shape",definition:"A branching shape with no cycles. Every edge is a bridge.",level:"core"},
    gridShape:{name:"Grid shape",definition:"A square lattice of cells. Its cycles give every edge a detour.",level:"core"},
    shortestRoutes:{name:"Shortest routes",definition:"How many different open routes tie for the fewest steps between two cells. Counting routes is not measuring distance.",level:"core"},
    wall:{name:"Wall",definition:"A connection with permeability 0. The two cells sit side by side, but no route crosses it until it opens.",level:"core"},
    walkingDistance:{name:"Walking distance",definition:"The fewest steps between two cells along open connections. Cells side by side on the board can be far apart on foot.",level:"core"},
    edgeWalk:{name:"Edge walk",definition:"Moving from corner to neighbouring corner along edges, the way the simplex method moves around a polytope.",level:"advanced",source:"family380"},
  };
  const relations=[
    {from:"graph",type:"contains",to:"path",basis:"definition",status:"established"},
    {from:"path",type:"can-witness",to:"connectivity",basis:"definition",status:"established"},
    {from:"cycle",type:"provides-alternate-route-for",to:"edgeRemoval",basis:"definition",status:"established"},
    {from:"bridge",type:"removal-breaks",to:"connectivity",basis:"definition",status:"established"},
    {from:"cut",type:"disconnects",to:"connectivity",basis:"definition",status:"established"},
    {from:"cycleDecomposition",type:"partitions-into",to:"cyclePieces",basis:"lean-theorem-scope",status:"formalized-scope",source:"family181"},
    {from:"boundary",type:"changes-availability-of",to:"graphEdge",basis:"game-operator",status:"simulated"},
    {from:"availablePath",type:"permits",to:"fieldTransport",basis:"game-operator",status:"simulated"},
  ];
  const relations379=[
    {from:"pathShape",type:"every-seal-cuts-the-ends",to:"connectivity",basis:"lean-theorem-scope",status:"scope-illustration",source:"family379"},
    {from:"treeShape",type:"every-edge-is-a-bridge",to:"bridge",basis:"lean-theorem-scope",status:"scope-illustration",source:"family379"},
    {from:"gridShape",type:"gives-every-edge-a-detour",to:"cycle",basis:"lean-theorem-scope",status:"scope-illustration",source:"family379"},
  ];
  const relations380=[
    {from:"wall",type:"lengthens",to:"walkingDistance",basis:"lean-theorem-scope",status:"scope-illustration",source:"family380"},
    {from:"edgeWalk",type:"can-take-many-steps-between-close",to:"walkingDistance",basis:"lean-theorem-scope",status:"scope-illustration",source:"family380"},
  ];
  const formalArtifacts={
    cycleDecompositionMain:{path:"OAI/Combinatorics/CycleDecomposition/Main.lean",kind:"formalized theorem file"},
    layerCosts:{path:"OAI/Combinatorics/CycleDecomposition/LayerCosts.lean",kind:"Lean module"},
    uniformLayers:{path:"OAI/Combinatorics/CycleDecomposition/UniformLayers.lean",kind:"Lean module"},
  };
  const formalDependencies=[
    {from:"cycleDecompositionMain",type:"formal-import",to:"layerCosts"},
    {from:"layerCosts",type:"formal-import",to:"uniformLayers"},
  ];
  const lessons=[
    {id:"graph",stage:"observe",title:"Read the arena as a graph",body:"Treat each cell as a vertex and each connection as an edge. Field transport can use only edges whose effective permeability is above zero.",prompt:"In the starting arena, can quantity travel from a to c?",choices:["Yes, there is a path","No, they are not adjacent"],answer:0,feedback:"Yes. Adjacency is not required: a → b → c is a path. A longer route also exists through d and e."},
    {id:"cycle",stage:"predict",title:"Use a cycle to predict a detour",body:"The edges b–c, c–e, e–d and d–b form a cycle. Closing one edge of a cycle leaves the other three as a route between its endpoints.",prompt:"If you seal b–c, can field still travel from a to c?",choices:["Yes, via b–d–e–c","No, every route uses b–c"],answer:0,feedback:"Yes. The cycle supplies the detour b → d → e → c. Try Boundary · seal b—c and advance transport to see the route's consequence."},
    {id:"bridge",stage:"derive",title:"Find the bridge and the cut",body:"The edge a–b is a bridge: it is the only connection from a to the rest of the arena. Removing it increases the component count, so no field can leave a.",prompt:"Which single edge disconnects a from all other cells when removed?",choices:["a–b","b–c"],answer:0,feedback:"a–b is a bridge. By contrast, b–c is on a cycle, so its removal leaves an alternate path."},
    {id:"decomposition",stage:"transfer",title:"From this toy graph to a theorem",body:"The arena's five edges split into one four-edge cycle and the single edge a–b. Family 181 studies the general statement: every finite simple undirected graph has an edge partition into at most Cn simple cycles and single edges, for an absolute constant C.",prompt:"Does the theorem's edge partition require every edge to belong to a cycle?",choices:["No; leftover edges may be single edges","Yes; bridges are excluded"],answer:0,feedback:"No. The theorem explicitly allows single-edge pieces, which is why bridge edges fit the decomposition too."},
  ];
  // Shapes and sums (family 379, M2a). One board: a path p1..p5 on row 0, a complete binary tree t1..t7 on rows 1-3,
  // a 3 x 3 grid g00..g22 on rows 4-6. Cells sit at integer x and y; the lab places them with grid-column x+1.
  const shapeCell=(id,x,y,q=0)=>({id,x,y,q,volume:2});
  const shapeLink=(a,b)=>({id:a+"-"+b,a,b,conductance:1,basePermeability:1});
  const shapesArena={
    actorCell:"p1",
    cells:[
      shapeCell("p1",0,0,8),shapeCell("p2",1,0),shapeCell("p3",2,0),shapeCell("p4",3,0),shapeCell("p5",4,0),
      shapeCell("t1",2,1,8),shapeCell("t2",1,2),shapeCell("t3",3,2),shapeCell("t4",0,3),shapeCell("t5",1,3),shapeCell("t6",3,3),shapeCell("t7",4,3),
      shapeCell("g00",0,4,8),shapeCell("g01",0,5),shapeCell("g02",0,6),
      shapeCell("g10",1,4),shapeCell("g11",1,5),shapeCell("g12",1,6),
      shapeCell("g20",2,4),shapeCell("g21",2,5),shapeCell("g22",2,6),
    ],
    connections:[
      shapeLink("p1","p2"),shapeLink("p2","p3"),shapeLink("p3","p4"),shapeLink("p4","p5"),
      shapeLink("t1","t2"),shapeLink("t1","t3"),shapeLink("t2","t4"),shapeLink("t2","t5"),shapeLink("t3","t6"),shapeLink("t3","t7"),
      shapeLink("g00","g10"),shapeLink("g10","g20"),shapeLink("g01","g11"),shapeLink("g11","g21"),shapeLink("g02","g12"),shapeLink("g12","g22"),
      shapeLink("g00","g01"),shapeLink("g01","g02"),shapeLink("g10","g11"),shapeLink("g11","g12"),shapeLink("g20","g21"),shapeLink("g21","g22"),
    ],
  };
  const shapesLessons=[
    {id:"paths",stage:"observe",title:"Count the routes on a path",body:"Each shape is a set of cells joined by connections. A shortest route is one with the fewest steps. The route readout under the board counts how many shortest routes tie.",prompt:"On the path, how many different shortest routes run from p1 to p5?",choices:["One","Four"],answer:0,feedback:"One. A path has exactly one route between any two cells: here, 4 steps."},
    {id:"tree-bridges",stage:"predict",title:"A tree has no detours",body:"A tree has no cycles, so every edge is a bridge. Seal t2—t4 under Operations, then read the t4→t7 entry in the readout.",prompt:"Seal t2—t4. Can t4 still reach the root t1?",choices:["No: every edge of a tree is a bridge","Yes: there is a detour"],answer:0,feedback:"No. t4 hangs off t2 alone, so cutting t2—t4 leaves t4 with no route out. This is the bridge lesson from Graph theory, on a bigger shape."},
    {id:"grid-routes",stage:"derive",title:"A grid is full of cycles",body:"Corner to corner on a 3 × 3 grid takes 4 steps, and each step is either right or down. The readout counts the shortest routes that tie.",prompt:"Corner g00 to corner g22 is also 4 steps. How many different shortest routes are there?",choices:["Six","One"],answer:0,feedback:"Six: pick which 2 of the 4 steps go right (4 choose 2). Seal g10—g11 and 4 remain. A grid is full of cycles."},
    {id:"one-seal",stage:"transfer",title:"Which shape survives one cut?",body:"Seal any one edge on the board and see which shape keeps its two ends connected: a path keeps 0 of 4 seals, a tree keeps 2 of 6 seals for t4 to t7, and a grid keeps 12 of 12 seals for g00 to g22. Family 379 is cited here as Loci's illustration of what the manuscript claims: the manuscript claims VP ≠ VNP, and Lean's scope records that state sums on a path, a complete binary tree and a square grid separate formulas, branching programs, circuits and VNP. The review is unchecked. These three shapes really do differ, even at the same distance. What the theorem says about sums on them is in the scope doc. No route count stands in for the proof.",prompt:"Seal any one edge you like. Which shape always keeps its two ends connected?",choices:["The grid","The tree"],answer:0,feedback:"The grid. Its cycles give every edge a detour; a path and a tree have none to spare."},
  ];
  // The long walk (family 380, M2b). A 3 x 3 snake s1..s9: row 0 left to right, row 1 right to left, row 2 left to
  // right. The links between rows that are not on the snake are walls (boundaryFactor 0), so s1 sits beside s6 yet is
  // 5 steps from it on foot. One action opens the s1-s6 wall, one closes it again.
  const wallLink=(a,b)=>({...shapeLink(a,b),boundaryFactor:0});
  const walkArena={
    actorCell:"s1",
    cells:[
      shapeCell("s1",0,0,8),shapeCell("s2",1,0),shapeCell("s3",2,0),
      shapeCell("s6",0,1),shapeCell("s5",1,1),shapeCell("s4",2,1),
      shapeCell("s7",0,2),shapeCell("s8",1,2),shapeCell("s9",2,2),
    ],
    connections:[
      shapeLink("s1","s2"),shapeLink("s2","s3"),shapeLink("s3","s4"),shapeLink("s4","s5"),
      shapeLink("s5","s6"),shapeLink("s6","s7"),shapeLink("s7","s8"),shapeLink("s8","s9"),
      wallLink("s1","s6"),wallLink("s2","s5"),wallLink("s5","s8"),wallLink("s4","s9"),
    ],
  };
  const walkLessons=[
    {id:"walk-close",stage:"observe",title:"Close on the board, far on foot",body:"The nine cells make one snake: along the top row, back along the middle, out along the bottom. Every other link between rows is a wall. The route readout under the board counts steps along open connections only.",prompt:"s1 and s6 sit side by side, with a wall between. How many steps from s1 to s6 along open connections?",choices:["Five","One"],answer:0,feedback:"Five: s1 → s2 → s3 → s4 → s5 → s6. Side by side on the board is not side by side on foot."},
    {id:"walk-open",stage:"predict",title:"Open one wall",body:"The far end s9 is 8 steps from s1 while every wall is shut. Open the s1—s6 wall under Operations, then read s1→s9 in the readout.",prompt:"Open the s1—s6 wall. How many steps from s1 to s9 now?",choices:["Four","Eight"],answer:0,feedback:"Four: s1 → s6 → s7 → s8 → s9. One opened wall halves the walk. Close it again and the walk is 8 once more."},
    {id:"walk-bridges",stage:"derive",title:"A snake is a path",body:"With every wall shut the snake is one long path, and Graph theory's bridge lesson applies: an edge is a bridge when removing it cuts the graph in two.",prompt:"With every wall shut, how many of the snake's eight links are bridges?",choices:["All eight","None"],answer:0,feedback:"All eight. A path has no cycles, so cutting any one of its links leaves s1 and s9 apart."},
    {id:"walk-polytope",stage:"transfer",title:"The long walk on a polytope",body:"Family 380 is cited here as Loci's illustration, in the evidence rule's words. The manuscript claims, and Lean's scope records, simple polytopes whose edge distance outgrows every fixed power of their facet count, even when one step may cross a small face: the polynomial Hirsch conjecture, disproved. The simplex method walks along those edges. The family's other manuscript claims a strongly polynomial method for linear programming (Smale's ninth problem), whose step count depends only on how many variables and constraints there are. The review is unchecked. A nine-cell snake is not a polytope, and no step count here stands in for either proof.",prompt:"What does the long walk warn about walking along edges?",choices:["A few walls can make a very long walk between close points","Few walls always mean a short walk"],answer:0,feedback:"Right. Here the walls turned s6, a cell beside s1, into a 5-step walk. For the polytopes in family 380 the manuscript claims, and Lean's scope records, a walk that outgrows every fixed power of their size; the review is unchecked."},
  ];
  const graphTrack={
    id:"graph",title:"Graph theory",source,masteryKey:"loci:combat:math:graph-theory:v1",
    arena:null,actions:null,board:{cols:3,rows:2},readout:[],
    defs:["graph","path","connectivity","cycle","bridge","cycleDecomposition"],
    relations,lessons,formal:true,
  };
  const shapesTrack={
    id:"shapes",title:"Shapes and sums",source:source379,masteryKey:"loci:combat:math:shapes:v1",
    arena:shapesArena,board:{cols:5,rows:7},
    actions:[
      ["Boundary · seal t2—t4 (tree edge)",{type:"boundary",connectionIds:["t2-t4"],factor:0,cost:2}],
      ["Boundary · seal g10—g11 (grid edge)",{type:"boundary",connectionIds:["g10-g11"],factor:0,cost:2}],
    ],
    readout:[{from:"p1",to:"p5",label:"p1→p5"},{from:"t4",to:"t7",label:"t4→t7"},{from:"g00",to:"g22",label:"g00→g22"}],
    defs:["pathShape","treeShape","gridShape","shortestRoutes"],
    relations:relations379,lessons:shapesLessons,formal:false,
  };
  const walkTrack={
    id:"walk",title:"The long walk",source:source380,masteryKey:"loci:combat:math:walk:v1",
    arena:walkArena,board:{cols:3,rows:3},
    actions:[
      ["Boundary · open the s1—s6 wall",{type:"boundary",connectionIds:["s1-s6"],factor:1,cost:2}],
      ["Boundary · close it",{type:"boundary",connectionIds:["s1-s6"],factor:0,cost:2}],
    ],
    readout:[{from:"s1",to:"s6",label:"s1→s6"},{from:"s1",to:"s9",label:"s1→s9"}],
    defs:["wall","walkingDistance","path","bridge","edgeWalk"],
    relations:relations380,lessons:walkLessons,formal:false,
  };
  const tracks=[graphTrack,shapesTrack,walkTrack];
  // routeCount: shortest-route count over open connections (BFS layers, as arena-check.cjs). Learning data only:
  // nothing in web/combat/engine/ reads it. Unreachable pairs return { steps: null, routes: 0 }.
  function routeCount(state,from,to,E){
    const dist={[from]:0},ways={[from]:1},queue=[from];
    for(let i=0;i<queue.length;i++){
      const h=queue[i];
      for(const e of state.connections){
        if(!(E.effectivePermeability(e)>0)||(e.a!==h&&e.b!==h))continue;
        const n=e.a===h?e.b:e.a;
        if(dist[n]===undefined){dist[n]=dist[h]+1;ways[n]=0;queue.push(n);}
        if(dist[n]===dist[h]+1)ways[n]+=ways[h];
      }
    }
    if(dist[to]===undefined)return {steps:null,routes:0};
    return {steps:dist[to],routes:ways[to]};
  }
  return {source,source379,source380,concepts,relations,relations379,relations380,formalArtifacts,formalDependencies,lessons,shapesArena,walkArena,tracks,routeCount};
});
