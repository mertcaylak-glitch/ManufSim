import type { AboutModule } from './types';

export const casting: AboutModule = {
  sand: [
    "The oldest and most used casting process: metal is poured into a mould of packed sand that is broken after one casting.",
    "A pattern forms the cavity in the two halves of the mould, cope and drag; cores form the holes. The melt runs through sprue, runner and gate into the cavity. A riser stays liquid longer than the casting and feeds its shrinkage.",
    "Engine blocks, machine bases, pump housings and valves: almost any metal, any size, from one piece to large series.",
    "Rough surface and wide tolerances, so functional surfaces are machined. Every casting needs a new mould.",
  ],
  shell_investment: [
    "A precision casting process with a wax pattern that is melted out of a one-piece ceramic mould, also called the lost-wax process.",
    "Wax patterns are assembled to a tree and dipped several times into ceramic slurry and stucco. The wax is melted out, the shell is fired, and the metal is poured into the hot mould. The shell is broken away afterwards.",
    "Turbine blades, medical implants, jewellery and small complex parts of alloys that are hard to machine.",
    "Many working steps make the process slow and expensive, and the parts are mostly small. In return there is no parting line and little machining.",
  ],
  permanent_mold: [
    "Metal is poured by gravity into a metal mould that is used thousands of times.",
    "The two halves of the mould are preheated, coated, closed and filled. The metal mould takes the heat away quickly, so the casting gets a fine grain. Then the mould opens and the part is ejected.",
    "Pistons, cylinder heads, wheels and kitchenware of aluminium, magnesium and copper alloys.",
    "The mould is expensive, so larger series are needed. Shapes must be simple enough to leave the mould, and steel is usually too hot for it.",
  ],
  die_casting: [
    "Melt is injected into a steel die under high pressure; in the cold-chamber machine it is ladled into the shot sleeve for every shot.",
    "A plunger pushes the melt slowly to the gate and then very fast into the cavity. The pressure is held while the metal freezes. The die opens, and pins eject the casting.",
    "Large series of thin-walled aluminium, magnesium and copper parts such as gearbox housings and laptop frames.",
    "Machine and die are expensive. The die must be clamped with a large force, trapped air causes pores, and metals with high melting points destroy the die.",
  ],
  hot_chamber: [
    "Die casting with the injection cylinder standing inside the bath of melt, for metals with a low melting point.",
    "The gooseneck fills by itself through a port. The plunger closes the port and presses the melt through the nozzle into the die. After freezing, the plunger returns, the die opens and the part is ejected.",
    "Small zinc, tin and lead parts in very large numbers: fittings, locks, toys, zipper parts.",
    "It is faster than the cold-chamber process, but aluminium attacks the steel parts in the bath, so it is limited to low-melting alloys.",
  ],
  squeeze: [
    "A mixture of casting and forging: the metal freezes under the pressure of a press.",
    "A measured amount of melt is poured into the lower die. The punch closes the die and keeps the metal under high pressure until it is solid. The pressure closes pores and presses the metal against the die, so it freezes fast.",
    "Highly loaded aluminium parts such as wheels, pistons, brackets and steering parts, also with fibre reinforcement.",
    "The amount of metal must be exact, the dies are expensive and the shapes are simpler than in die casting.",
  ],
  vacuum: [
    "The mould is held above the melt and filled from below by a vacuum, against gravity.",
    "The gates of a porous mould are dipped into the bath. The vacuum above the mould sucks the melt gently upward. When the parts are solid, the vacuum is released and the metal in the central sprue flows back into the bath.",
    "Thin-walled, complex castings, also of reactive alloys.",
    "Very little metal is lost and the melt stays clean, because it is taken from below the surface. The equipment is more complex, and the height of the parts is limited by the pressure difference.",
  ],
  slush: [
    "A process for hollow castings without a core: only the skin that freezes at the mould wall is kept.",
    "A metal mould is filled and the melt begins to freeze from the wall. When the skin is thick enough, the mould is turned over and the liquid metal is poured out. The thickness grows roughly with the square root of time.",
    "Decorative hollow objects such as statues, lamp bases and toys of zinc, tin and lead alloys.",
    "Only the outside is accurate. The inside is rough and the wall thickness is hard to control, so the parts are not used for loads.",
  ],
  centrifugal: [
    "Pipes and rings are cast in a rotating mould; the centrifugal force shapes the inner surface, so no core is needed.",
    "Melt is poured into the spinning mould and spreads along the wall. The force presses the dense metal outward, while lighter impurities and gas collect at the inner surface.",
    "Water and sewer pipes, cylinder liners, bushings and bearing rings.",
    "Only round hollow parts are possible. If the speed is too low, the metal rains down from the top. The inner surface contains the impurities and is machined.",
  ],
  continuous: [
    "Melt is turned into an endless solid strand of constant cross-section.",
    "The melt flows from the ladle through a tundish into a water-cooled, bottomless copper mould. A solid skin forms there, rolls pull the strand out, water sprays freeze its core, and it is cut to length.",
    "Most of the world's steel, and aluminium and copper as slabs, blooms and billets for rolling, forging and extrusion.",
    "It pays only for large amounts. If the skin is too thin when it leaves the mould, it tears and melt breaks out, so the speed is limited.",
  ],
};

export const castingx: AboutModule = {
  shell_molding: [
    "A sand casting process with a thin, hard shell of resin-bonded sand instead of a thick block of moist sand.",
    "Sand coated with resin falls onto a hot metal pattern. The heat melts and cures the resin next to the pattern to a shell; the loose sand falls back. Two shells are glued or clamped together and filled.",
    "Gears, connecting rods, cylinder heads and other small accurate parts in series.",
    "Better surface and accuracy than green sand, but the metal pattern and the resin cost more, and the size of the parts is limited.",
  ],
  ceramic_mold: [
    "A precision process with a mould of refractory ceramic for metals that melt at high temperatures.",
    "A slurry of fine zircon or silica powder and a gelling agent is poured over the pattern. It gels, is stripped from the pattern and fired. The halves are assembled and the metal is poured.",
    "Impellers, dies for forming, and complex parts of steel, stainless steel and superalloys.",
    "Good accuracy and surface, but the mould material is expensive and every mould is used once.",
  ],
  plaster_mold: [
    "Casting in a mould of gypsum plaster, which gives a very smooth surface.",
    "Plaster slurry is poured around the pattern and sets. The mould is then baked for hours to remove all moisture. The plaster conducts heat badly, so the metal stays liquid long and fills thin walls.",
    "Locks, valves, gears and ornaments of aluminium, magnesium, zinc and copper alloys.",
    "Not possible for iron and steel, because plaster breaks down at about 1200 °C. Low permeability and long drying make it slow.",
  ],
  lost_foam: [
    "The pattern is made of plastic foam and stays in the mould; the melt burns it away and takes its place.",
    "The foam pattern with its gating is coated with a refractory layer and packed in loose dry sand. The melt evaporates the foam in front of it, and the gas escapes through the coating into the sand.",
    "Engine blocks, cylinder heads and complex parts that would otherwise need many cores.",
    "There are no parting lines and no cores, but every casting needs a new pattern. The gas can cause defects if it does not escape.",
  ],
  vertical_flaskless: [
    "Automatic green-sand moulding without flasks; the sand blocks themselves form the row of moulds.",
    "Sand is blown between two vertical pattern plates and squeezed. The block is pushed against the one before it, so its front and the back of the last block form a cavity. The row moves past the pouring station.",
    "Brake discs, housings and other small and medium iron castings in very large numbers.",
    "The patterns must suit the machine, cores must be placed quickly, and the size of the castings is limited.",
  ],
  low_pressure: [
    "The mould stands above the melt and is filled calmly from below by a small gas pressure.",
    "Gas pressure on the closed bath, about 0.1 MPa, pushes clean melt up a stalk into the mould. The metal freezes from the top down toward the stalk, which acts as the riser. Then the pressure is released.",
    "Steel railway wheels in graphite moulds, aluminium wheels and cylinder heads in metal moulds.",
    "High yield and few pores, but one cycle takes long, and the furnace and mould form an expensive unit.",
  ],
  semicentrifugal: [
    "A solid round casting is made in a mould that rotates about its own axis.",
    "The melt enters at the centre and is driven outward through hub and spokes to the rim. The pressure grows with the radius, so the rim becomes the densest part.",
    "Wheels with spokes, pulleys and gear blanks.",
    "Only for shapes with rotational symmetry. The centre is less dense and contains impurities, so it is suitable where the hub is bored out.",
  ],
  centrifuging: [
    "Several moulds stand around a central sprue on a turning table; the rotation feeds them all.",
    "The melt is poured into the middle. The centrifugal force pushes it through the runners into cavities away from the axis. The parts need no symmetry.",
    "Jewellery, dental crowns and small detailed parts.",
    "The parts must be small and the moulds balanced. The pressure in each cavity depends on its distance from the axis.",
  ],
  strip_casting: [
    "Melt is cast directly to a thin strip or slab that goes straight to the rolling mill.",
    "The metal flows between two water-cooled moving belts or rolls. It freezes while it travels with them and leaves at the same speed.",
    "Aluminium, copper and zinc strip, and thin steel strip.",
    "It saves reheating and hot-rolling steps. Speed, cooling and melt level must match exactly, or the strip cracks or stays liquid inside.",
  ],
  single_crystal: [
    "A casting process that controls the direction of freezing, so that a turbine blade has only long grains or is one single crystal.",
    "The mould stands on a cooled copper plate and is lowered slowly out of the furnace, so the metal freezes from the bottom up. A helical channel lets only one grain pass, and it fills the whole blade.",
    "Blades in the hottest part of jet engines and gas turbines.",
    "Without grain boundaries the blade resists creep much better. The process is slow and expensive, and grains that start in a wrong place make the part scrap.",
  ],
  czochralski: [
    "A method to pull a large, perfect single crystal out of a melt.",
    "A small seed crystal touches the surface of very pure molten silicon. It is pulled up slowly while it rotates, and the melt freezes onto it in the same crystal orientation. Speed and temperature control the diameter.",
    "Silicon crystals for computer chips and solar cells.",
    "It takes many hours. Impurities from the crucible enter the crystal, and any disturbance can end the single crystal.",
  ],
  melt_spinning: [
    "A process that freezes metal so quickly that it has no time to form crystals.",
    "A thin jet of melt hits a fast-spinning cold copper wheel. It freezes at about a million kelvin per second and leaves as a ribbon of metallic glass.",
    "Cores of efficient transformers, and starting material for magnets.",
    "Only thin ribbons are possible, since thicker metal cools too slowly. The ribbon crystallises again if it becomes too hot.",
  ],
  fluidity_spiral: [
    "A foundry test that shows how well a melt fills a mould.",
    "Melt with a known temperature is poured into a long spiral channel. It runs until it freezes; the length it reached is the measure of fluidity.",
    "Comparing alloys and choosing the pouring temperature for thin sections.",
    "The number depends on sand, channel and pouring method, so only tests under the same conditions can be compared. More superheat helps the flow but also brings more gas and coarser grains.",
  ],
};

export const castdefects: AboutModule = {
  sand_blow: [
    "A large, balloon-shaped gas cavity, usually at or just below the upper surface of the casting.",
    "Moisture and binder in the sand turn into gas when the hot metal arrives. If the gas cannot escape through the sand, it enters the melt and forms a bubble that is trapped when the metal freezes.",
    "Use permeable sand, vent holes, and less moisture and binder in mould and core.",
    "The cavity weakens the section and often appears only when the part is machined, after most of the work has been paid for.",
  ],
  pin_holes: [
    "Many small gas pores at or slightly below the surface.",
    "Liquid metal dissolves much more gas than solid metal. During freezing the gas, mostly hydrogen in aluminium, comes out of solution and forms small bubbles between the growing crystals.",
    "Degas and flux the melt, do not overheat it, and use dry moulds and tools.",
    "The pores reduce fatigue strength, spoil polished surfaces and make pressure-tight parts leak.",
  ],
  shrinkage: [
    "A depression in the surface or a rough void inside, at the place that freezes last.",
    "Most metals need less space when they are solid. While the outside freezes, liquid flows in to fill the gap. The region that freezes last is cut off from any supply, so a cavity remains.",
    "Place a riser that freezes after the casting, put chills at thick sections, and let the metal freeze toward the riser.",
    "The void reduces the load-carrying section exactly where the part is thickest, and it cannot be repaired by heat treatment.",
  ],
  cold_shut: [
    "A seam in the casting where two streams of metal met but did not fuse.",
    "The melt flows around a core or enters through two gates. The fronts have cooled and carry a skin when they meet, so they only lie against each other.",
    "Pour hotter and faster, use an alloy with better fluidity, and place the gates so that the flow paths are short.",
    "The seam acts like a crack: the part breaks or leaks there.",
  ],
  cold_shot: [
    "Small round metal globules enclosed in the casting.",
    "The melt splashes during pouring. The drops freeze and oxidise, then the rising metal surrounds them without melting them again.",
    "Pour calmly, use a tapered sprue with a well, and keep the speed at the gate low.",
    "The globules are not bonded to the metal around them. They act as weak points and hard spots during machining.",
  ],
  misrun: [
    "A casting that is not complete, because the metal froze before it filled the cavity.",
    "In thin sections the melt loses its heat quickly. The front freezes and blocks the way for the metal behind it, leaving rounded, smooth edges.",
    "Raise the pouring temperature, pour faster, choose an alloy with better fluidity or make the section thicker.",
    "The part has the wrong shape and is scrap; it can only be melted again.",
  ],
  penetration: [
    "A rough surface layer in which metal and sand grains are mixed.",
    "Very fluid metal under pressure enters the spaces between the sand grains of the mould or core and freezes there.",
    "Pack the sand harder, use finer sand, coat the mould with a wash and reduce the superheat.",
    "The layer is hard to clean and wears cutting tools quickly.",
  ],
  mold_shift: [
    "A step in the casting at the parting line.",
    "Cope and drag were not exactly above each other when the metal was poured, or the cope moved, so the two halves of the shape do not fit.",
    "Use guide pins that are not worn, and clamps or weights on the cope.",
    "The step costs extra grinding; if it is larger than the machining allowance, the part is scrap. A shifted core causes uneven walls in the same way.",
  ],
};
