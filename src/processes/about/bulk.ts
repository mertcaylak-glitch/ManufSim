import type { AboutModule } from './types';

export const extrusion: AboutModule = {
  direct: [
    "A billet is pushed through a die, like toothpaste out of a tube; ram and product move in the same direction.",
    "The billet lies in a container. The ram presses it against the die, and the metal flows out with the cross-section of the opening. The whole billet slides along the container wall, so friction makes the force highest at the start.",
    "Long bars, tubes and complicated profiles of aluminium, copper and steel, for example window frames.",
    "Container friction costs force and makes the flow uneven. The last part of the billet stays behind as a butt, and the cross-section is constant over the length.",
  ],
  indirect: [
    "The die moves into the billet instead of the billet through the container, also called backward or reverse extrusion.",
    "A hollow ram carries the die and presses it into the billet. The product leaves through the ram, against its direction. The billet does not move in the container, so there is almost no wall friction.",
    "Bars and wire stock of hard alloys, where a lower and constant force is important.",
    "The hollow ram is weaker and limits both force and product size. The long product is also difficult to support inside it.",
  ],
  hydrostatic: [
    "The billet is pushed through the die by a liquid under very high pressure instead of a ram.",
    "The ram compresses the liquid, which surrounds the billet on all sides. There is no friction at the container wall, and the liquid lubricates the die. The pressure around the metal also makes it more ductile.",
    "Brittle or difficult metals, clad wire and thin products with large reductions.",
    "Sealing the high pressure is difficult, every billet needs a prepared nose, and one cycle takes long. It is therefore rare in industry.",
  ],
  lateral: [
    "The metal leaves the container sideways, at an angle to the movement of the ram.",
    "The ram presses the billet down; the metal turns through 90° and flows through a die in the side wall. The turn costs additional deformation work.",
    "Covering electric cables with a sheath of lead or aluminium, and some special parts.",
    "The force is higher than in direct extrusion, and the product tends to bend because the metal flows faster on one side.",
  ],
  impact: [
    "A fast punch hits a slug, and the metal shoots up around it as a thin-walled can.",
    "The slug lies in a shallow die. The punch strikes it, and the metal can only escape through the gap between punch and die. Gap and punch decide the wall thickness.",
    "Tubes for toothpaste, aerosol cans, battery cases and cartridge cases of soft metals such as aluminium, lead and tin.",
    "Only for ductile metals and hollow round parts. The length is limited, because a long punch bends.",
  ],
  tube: [
    "A hollow billet is pressed over a mandrel, which gives a seamless tube.",
    "The mandrel passes through the billet and into the die opening. The metal flows through the ring between die and mandrel. The outer die sets the outside diameter, the mandrel the inside.",
    "Seamless tubes and hollow profiles of steel, copper and aluminium.",
    "Friction at the mandrel adds to the force. Mandrel and die must be exactly centred, otherwise the wall thickness varies.",
  ],
};

export const drawing: AboutModule = {
  wire_single: [
    "A rod or wire is pulled through a conical die and becomes thinner and longer.",
    "The pulling force acts on the wire that has already left the die. In the die cone the metal is squeezed inward and flows. It is done cold, so the wire hardens and gets a smooth, accurate surface.",
    "Electric wire, springs, fasteners, welding wire and bright steel bars.",
    "The stress in the drawn wire must stay below its yield strength, or it stretches and breaks. This limits the reduction of one pass, in practice to about 45 % or less.",
  ],
  wire_tandem: [
    "Several dies stand behind each other and draw a wire to its final size in one run.",
    "Between the dies the wire goes around driven drums, the capstans, which supply the pulling force. The wire becomes longer in every die, so each capstan turns faster than the one before.",
    "Thin copper, aluminium and steel wire in large quantities.",
    "Strain hardening adds up from die to die. When the ductility is used up, the wire has to be annealed. The speeds must match, or the wire breaks.",
  ],
  tube_sinking: [
    "A tube is pulled through a die without any tool inside.",
    "The die reduces the outside diameter. The inside is free, so the wall thickness changes only a little and the inner surface becomes rougher.",
    "Reducing the diameter of tubes when the inside does not have to be accurate, and as the first or last pass.",
    "Wall thickness and inner surface are not controlled, and thin walls can collapse.",
  ],
  tube_fixed_plug: [
    "A tube is drawn over a plug that a long rod holds in the die.",
    "The metal is squeezed between die and plug, so diameter and wall thickness are both reduced. The plug stands still and also smooths the inside.",
    "Tubes with an accurate wall and a good inner surface, such as hydraulic cylinders.",
    "Friction acts outside and inside, so the force is high and the reduction is limited. The length of the rod limits the length of the tube.",
  ],
  tube_floating_plug: [
    "A tube is drawn over a short, loose plug that finds its own position in the die.",
    "The plug has a cone. Friction pulls it into the die, and the pressure on its cone pushes it back, so it stays in balance without a rod.",
    "Very long copper and aluminium tubes that are drawn from coil to coil, for example for refrigerators.",
    "The angles of plug and die and the lubrication must fit together, otherwise the plug is pulled through or pushed out.",
  ],
  tube_moving_mandrel: [
    "A tube is drawn together with a long, hard bar inside it.",
    "Bar and tube move through the die at nearly the same speed. The friction at the bar helps to pull the metal, so larger reductions are possible than with a fixed plug.",
    "Tubes with thin walls and good inner surfaces.",
    "The bar has to be removed from the tube afterwards, often by a light rolling pass, and its length limits the tube.",
  ],
};

export const forging: AboutModule = {
  open_cyl: [
    "A cylinder is pressed between two flat dies; it becomes shorter and wider. This is called upsetting.",
    "The metal flows outward freely. Friction at the dies slows the end faces, so the side bulges. Contact area and friction grow during the stroke, and so does the force.",
    "First step of many forgings; discs, rings and shaft ends, also of very large size.",
    "Accuracy is low and the part needs machining. A cylinder that is more than about three times as high as wide can buckle.",
  ],
  open_rect: [
    "A block is pressed between flat dies and spreads only in one direction, in plane strain.",
    "Because the width is held constant, the height goes completely into length. The pressure is lowest at the free edges and highest in the middle, the so-called friction hill.",
    "A model for forging long bars and slabs step by step, and for understanding pressure in rolling.",
    "Real blocks also spread sideways. The thinner the block, the more friction dominates and the faster the force grows.",
  ],
  closed: [
    "A hot blank is pressed into two dies that contain the shape of the part.",
    "The metal fills the cavity, and the excess flows into a thin gap as flash. The flash cools quickly and resists the flow, which raises the pressure and forces the metal into the corners. It is trimmed off later.",
    "Connecting rods, crankshafts, gears, hand tools and aircraft parts: strong, with grain flow that follows the shape.",
    "The dies are expensive and the forces high. Metal is lost as flash, and complex parts need several die steps.",
  ],
  flashless: [
    "Forging in completely closed dies, so that no flash is formed.",
    "The blank has exactly the volume of the part. The punch closes the die, and the metal has to fill the whole cavity. The pressure rises steeply when the last corners fill.",
    "Bevel gears, bearing races and other near-net-shape parts with little or no machining.",
    "The volume must be exact: too little leaves unfilled corners, too much can overload die and press.",
  ],
  heading: [
    "The end of a bar or wire is upset to form a head.",
    "The bar is clamped in a die with a free length sticking out. The punch presses this length into the shape of the head. It is mostly done cold, on fast automatic machines.",
    "Bolts, screws, rivets and nails.",
    "The free length must not be much more than three times the diameter, otherwise it buckles. Larger heads are formed in several blows.",
  ],
  piercing: [
    "A punch is pressed into the surface of a workpiece to make a cavity.",
    "The metal below the punch flows aside and upward. No material is removed. Because the surrounding metal holds the zone together, the pressure is several times the flow stress.",
    "Cavities in forging and moulding dies (hubbing), hexagon sockets in screws, and preparing hollow parts.",
    "The high pressure limits depth and size of the cavity, and the punch must be much harder than the work.",
  ],
  orbital: [
    "A tilted upper die rolls around on the workpiece and touches only a part of it at a time.",
    "The die axis is inclined a few degrees and wobbles. The small contact zone moves around the part, and each turn deforms it a little more.",
    "Flat discs, bevel gears, wheel hubs and bearing rings.",
    "The force is much smaller than with a full die, and the process is quiet. It takes 10 to 20 turns per part and suits mainly round, flat shapes.",
  ],
};

export const rolling: AboutModule = {
  flat_2high: [
    "The simplest rolling mill: a strip passes between two rolls that turn in opposite directions and becomes thinner.",
    "Friction pulls the strip into the gap. At entry the strip is slower than the rolls, at exit faster; at the neutral point the speeds are equal. The width hardly changes, so the length grows.",
    "Breaking down ingots and slabs, plates, and simple sheet rolling.",
    "Large rolls give long contact and high forces, and they bend. The possible reduction per pass is limited by friction: Δh = μ²R.",
  ],
  flat_4high: [
    "Two small work rolls deform the strip, and two large rolls behind them keep them from bending.",
    "Small rolls have a short contact with the strip, so force and power are lower. The big backup rolls carry the force.",
    "Hot and cold rolling of wide plate and sheet with even thickness.",
    "More expensive than a two-high mill. Small rolls take a smaller bite, because the largest reduction grows with the roll radius.",
  ],
  cluster: [
    "A mill in which very thin work rolls are supported by a whole group of rolls, also known as Sendzimir mill.",
    "The thin work rolls need little force even for hard metals. Several layers of support rolls prevent them from bending in any direction.",
    "Thin strip and foil of stainless steel, titanium and other strong alloys with narrow tolerances.",
    "Many rolls and bearings make the mill expensive, and cooling the small rolls is difficult.",
  ],
  tandem: [
    "Several rolling stands stand in one line, and the strip runs through all of them at the same time.",
    "Every stand reduces the thickness. The volume per second is the same everywhere, so the strip and the rolls become faster from stand to stand.",
    "Sheet steel for cars, cans and appliances in very large quantities.",
    "Speeds and tensions between the stands must be controlled exactly, or the strip tears or forms a loop. The investment is very high.",
  ],
  shape: [
    "Grooved rolls give a bar the form of a beam, rail or other profile.",
    "The hot bar passes a series of grooves, each closer to the final shape. All parts of the section must be stretched by the same amount.",
    "I-beams, channels, rails, angles and reinforcing bars.",
    "Designing the pass sequence is difficult: if one part of the section stretches more than another, the product warps or cracks. Every profile needs its own rolls.",
  ],
  ring: [
    "A thick ring is rolled to a thinner ring with a larger diameter.",
    "The wall of the ring is squeezed between a driven roll and an idle roll. The volume stays constant, so the ring grows in diameter while it turns. Axial rolls can control the height.",
    "Bearing races, flanges, gear rings, railway tyres and rings for turbines.",
    "The ring needs a pierced blank. Growing too fast makes it oval or lets it climb out of the rolls.",
  ],
  thread: [
    "A thread is pressed into a bar by dies instead of being cut.",
    "Two flat or round dies with the thread profile roll the blank between them. The metal flows from the root into the crest, so the blank starts with about the pitch diameter. It is usually done cold.",
    "Bolts, screws and threaded rods in very large numbers.",
    "Rolled threads are stronger in fatigue, need no scrap and are made very fast, but the metal must be ductile and the blank diameter accurate.",
  ],
  piercing: [
    "A solid hot bar is turned into a thick-walled tube, a method known as the Mannesmann process.",
    "Two inclined rolls turn the bar and squeeze it. The changing compression creates tension in the centre, where a cavity opens. A mandrel gives the hole its size, and the inclined rolls also push the bar forward.",
    "First step in making seamless steel pipes for oil, gas and boilers.",
    "The steel must be clean and ductile at rolling temperature. The rough tube needs further rolling to its final size.",
  ],
};

export const bulkx: AboutModule = {
  swaging: [
    "Fast hammering dies reduce the diameter of a bar or tube.",
    "Two to four dies turn around the work and are pressed inward many times per second by rollers. The bar is fed slowly between them. With a mandrel inside, a tube also gets an exact inner shape.",
    "Pointed bar ends for drawing, stepped shafts, cable fittings, tubes and even rifled gun barrels.",
    "The process is noisy and limited to rather small diameters. Without a mandrel the tube wall becomes thicker.",
  ],
  roll_forging: [
    "A heated bar is shaped along its length between two rolls that have grooves only on a part of their surface.",
    "The bar is placed between the rolls while the gap is open. During the turn the grooves squeeze and stretch it. The bar goes through several grooves one after the other.",
    "Tapered axles, leaf springs, knives, and preforms for closed-die forging.",
    "Only elongated shapes are possible, and every shape needs its own rolls.",
  ],
  skew_rolling: [
    "Balls are rolled continuously from a round bar.",
    "Two rolls with helical grooves stand at an angle, so they turn the bar and pull it forward. The ridges cut deeper and deeper until round blanks separate.",
    "Blanks for bearing balls and grinding balls in very large numbers.",
    "The blanks still need heat treatment, grinding and lapping, and the rolls are expensive to make.",
  ],
  coining: [
    "A blank is pressed in completely closed dies so that the finest details appear on both sides.",
    "The metal cannot escape, so the pressure rises to five or six times its flow stress and forces it into every line. No lubricant is used, because it would be trapped and spoil the details.",
    "Coins, medals, jewellery and the exact sizing of forged parts.",
    "Very high pressures limit the size and wear the dies. The volume of the blank must be exact.",
  ],
  cogging: [
    "A long, thick bar is forged thinner step by step with small bites.",
    "Two narrow dies press only a short piece at a time. After each bite the bar is moved forward, and turned between passes. A small contact area needs only a moderate force.",
    "Breaking the cast structure of ingots, long shafts and large blocks.",
    "It takes many strokes and a skilled operator or manipulator. The surface is uneven and has to be machined.",
  ],
  three_high: [
    "Three rolls stand above each other, so the strip can be rolled in both directions without reversing the mill.",
    "The strip goes forward between the upper pair, is lowered by a table, and returns between the lower pair. Every roll always turns in the same direction.",
    "Heavy plates and sections at moderate production.",
    "The lifting tables must handle heavy material, and roll sizes and speeds are tied together, so reversing two-high mills have mostly replaced it.",
  ],
  planetary: [
    "Many small work rolls travel around a large support roll and take a thick slab down to strip in one pass.",
    "Each small roll takes a tiny bite as it passes. Together they reduce the thickness by more than 90 %. Feed rolls have to push the slab into the mill.",
    "Hot strip of special steels in smaller plants.",
    "The mechanism is complicated and wears, and the surface shows small waves that a following stand must smooth.",
  ],
  tube_rolling: [
    "Rolls reduce the diameter and wall of a hollow tube; levelling rolls in a similar way straighten sheet.",
    "The pierced tube is rolled over a mandrel between grooved rolls. In levelling, sheet is bent up and down between small rolls, less each time, until it leaves flat.",
    "Seamless pipes; flat sheet and plate after hot or cold rolling.",
    "The mandrel must be removed and limits the length. Levelling cannot remove differences in thickness.",
  ],
  porthole_extrusion: [
    "A hollow profile is extruded from a solid billet; the mandrel is part of the die.",
    "Bridges hold the mandrel in the die. The metal divides around them, flows together again in the welding chamber, and is pressed together so strongly that it bonds. It leaves as a closed hollow section.",
    "Hollow aluminium profiles for windows, bicycle frames and heat exchangers.",
    "Works only for metals that weld well under pressure, mainly aluminium. The weld seams run along the whole length and must be free of lubricant and oxide.",
  ],
  bundle_drawing: [
    "Hundreds of wires are drawn together to make extremely thin fibres.",
    "The wires lie in a tube of another metal, which keeps them apart. The whole bundle is drawn many times. At the end the surrounding metal is dissolved.",
    "Metal fibres a few micrometres thick for filters, conductive plastics and heat-resistant textiles.",
    "The fibres are not perfectly round, and removing the sheath with acid costs time and money.",
  ],
};

export const bulkdefects: AboutModule = {
  laps: [
    "A fold in a forging: the surface has been pressed into itself.",
    "The web of the preformed blank is too thin. It buckles while the dies close, and the waves are pressed flat into folds.",
    "Give the preform more material in the web, so that it does not buckle.",
    "The two sides of the fold are oxidised and do not weld. The fold works like a crack and can start a fatigue failure.",
  ],
  internal_cracks: [
    "Cracks inside the ribs of a forging, although the outside looks good.",
    "The web is too thick. The ribs are full early, and the excess metal from the web still has to flow past them into the flash. It shears through the finished ribs.",
    "Use a thinner web in the preform and larger fillet radii.",
    "The cracks are invisible from outside and are found only with ultrasonic or similar tests.",
  ],
  small_fillets: [
    "The effect of the corner radius in the die on the flow of metal.",
    "With a small radius the metal cannot follow the corner. It leaves a gap, comes back later and folds onto itself. With a large radius it follows the curve and fills the cavity.",
    "Use generous fillet radii, and preforms that are close to the final shape.",
    "Small radii cause cold shuts in the part and also cracks in the die, because the stress concentrates in the corner.",
  ],
  wavy_edges: [
    "The edges of a rolled sheet are wavy while the middle is flat.",
    "The rolling force bends the rolls, so the gap is smaller at the edges. The edges become thinner and longer than the centre. The centre holds them back, and they buckle.",
    "Grind the rolls with a camber, use backup rolls or roll-bending devices, and reduce the force per pass.",
    "The sheet does not lie flat and causes trouble in later cutting and forming.",
  ],
  zipper_cracks: [
    "A row of cracks along the centre line of a rolled sheet.",
    "The rolls are bent, so the edges stretch more than the centre and pull it. If the metal has little ductility, it tears in the middle.",
    "Correct the camber of the rolls and roll at a temperature with enough ductility, or anneal between passes.",
    "The best part of the width is lost, and the sheet can tear completely in the next pass.",
  ],
  edge_cracks: [
    "Short cracks that run from the edges into a rolled sheet.",
    "The edges can spread sideways and lose contact pressure, so they are pulled in the rolling direction. With low ductility or a poor edge they tear.",
    "Use the right camber and edge rolls, trim damaged edges, and raise the ductility.",
    "The edges have to be cut off, which costs material. A deep crack can break the strip in the mill.",
  ],
  alligatoring: [
    "The end of a rolled slab splits in the middle plane and opens like a mouth.",
    "The surface layers deform more than the core. Together with weak places in the centre, for example from casting, this splits the slab when it leaves the rolls.",
    "Start from sound ingots, and choose reductions that deform the slab through its whole thickness.",
    "The split end must be cut off, and an open end can damage the next rolls.",
  ],
  surface_cracking: [
    "Cracks across the surface of an extruded product, often at regular distances; also called fir-tree cracking.",
    "High speed, friction and temperature heat the surface until the grain boundaries become weak. The friction in the die then tears the surface open.",
    "Lower the billet temperature and the extrusion speed.",
    "The product is scrap or must be machined. For this reason the alloy, and not the press, often decides the speed.",
  ],
  pipe: [
    "A funnel-shaped hole or a line of oxide in the end of an extruded bar.",
    "The centre of the billet flows faster than the outside, which is held by friction. Near the end the oxidised skin of the billet is drawn into the middle.",
    "Reduce friction and temperature differences, machine the billet surface, and leave the last part of the billet in the container.",
    "The affected length must be cut off. If it is missed, the bar has a weak core.",
  ],
  chevron: [
    "Arrow-shaped cracks inside an extruded or drawn bar, not visible from outside.",
    "With a large die angle and a small reduction only the outer layer is deformed. It pulls the rigid core along, and the core breaks again and again under tension.",
    "Use a smaller die angle, a larger reduction and clean material.",
    "The bar looks perfect but can break in service. Safety-critical parts are therefore checked with ultrasound.",
  ],
};
