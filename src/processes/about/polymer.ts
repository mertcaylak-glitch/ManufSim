import type { AboutModule } from './types';

export const plastics: AboutModule = {
  injection: [
    "Molten plastic is injected into a cooled steel mould and freezes to a finished part.",
    "A screw turns, melts the pellets and collects the melt in front of it. Then it moves forward like a piston and fills the mould. Pressure is held to make up for shrinkage, the part cools, and the mould opens.",
    "Housings, bottle caps, toys, gears and car parts: complex shapes in seconds and in huge numbers.",
    "Machine and mould are expensive. The clamping force grows with the projected area, and uneven walls cause sink marks and warping.",
  ],
  blow_molding: [
    "A hot plastic tube is blown up with air inside a mould.",
    "An extruder presses a tube, the parison, downward. The mould closes around it and pinches the bottom. Air presses the plastic against the cold wall, where it freezes.",
    "Bottles, canisters, fuel tanks and hollow toys.",
    "The wall becomes thinner where it is stretched most. The pinched ends are scrap that is ground and used again, and the neck is less exact than in injection-blow moulding.",
  ],
  thermoforming: [
    "A heated plastic sheet is drawn onto a mould by vacuum.",
    "The sheet is clamped and heated until it is soft. The air between sheet and mould is pumped out, and the outside air presses the sheet onto the form. It cools and is trimmed.",
    "Food trays, blister packs, refrigerator linings and bathtubs.",
    "Only open shells, not hollow or thick parts. Corners become thin, and the trimmed edge is waste. Moulds are cheap because the pressure is low.",
  ],
  extrusion_poly: [
    "A screw melts plastic and presses it continuously through a die.",
    "The turning screw carries pellets through a heated barrel. Friction and heaters melt them, and the thread builds up pressure. Drag flow pushes forward, back pressure from the die reduces the output. After the die the melt swells.",
    "Pipes, window profiles, sheets, cable insulation, and the melt for film and blow moulding.",
    "Only constant cross-sections. The die opening must be corrected for swelling, and cooling limits the speed.",
  ],
  blown_film: [
    "A thin plastic tube is blown up to a large bubble and becomes film.",
    "Melt leaves a ring-shaped die upward. Air inside widens the bubble, and rolls above pull it, so the film is stretched in both directions. Cooling air freezes it, and the bubble is laid flat.",
    "Bags, packaging film, agricultural and construction film.",
    "The film varies a little in thickness and is less clear than cast film. An unstable bubble or slow cooling limits the output.",
  ],
  compression_molding: [
    "A measured piece of plastic is pressed in a heated mould until it hardens.",
    "The charge, mostly a thermoset, is placed in the open hot mould. The press closes it, the material flows and cures chemically. Excess goes out as flash.",
    "Electrical parts, pot handles, tyres and fibre-reinforced car panels.",
    "Curing takes long, and thermosets cannot be melted again. Complex shapes and fine inserts are difficult.",
  ],
  viscosity: [
    "Viscosity describes how strongly a polymer melt resists flow.",
    "The shear stress is the viscosity times the shear rate. In polymer melts the long molecules line up when the flow becomes faster, so the viscosity falls: shear thinning. It also falls with temperature.",
    "Calculating pressure and output of extruders and injection moulds.",
    "One value holds only for one temperature and shear rate. The power law describes the middle range well, but not very slow flow.",
  ],
  composite_rom: [
    "The rule of mixtures estimates the properties of a plastic with fibres from the properties of both.",
    "Along the fibres both parts stretch equally, so the stiffness is the average weighted with the volume fractions. The fibres carry almost the whole load. Across the fibres the soft matrix decides.",
    "First design of parts of glass-fibre and carbon-fibre plastics.",
    "It assumes perfect bonding, straight continuous fibres and no pores. Real parts are weaker, and they are very different along and across the fibres.",
  ],
};

export const plasticsx: AboutModule = {
  plunger_injection: [
    "The older kind of injection moulding, with a plunger instead of a screw, and the main kinds of mould.",
    "The plunger pushes pellets past a heated torpedo and the melt into the mould. A two-plate mould opens once; a three-plate mould separates the parts from the runner by itself; a hot-runner mould keeps the runner molten.",
    "Small machines and special plastics; hot runners in large series.",
    "The plunger melts and mixes less evenly than a screw. More complex moulds save scrap but cost more.",
  ],
  insert_molding: [
    "A metal part is placed in the mould and surrounded by plastic.",
    "The insert is held in the open mould. The melt flows around it, shrinks onto it and locks into its knurls or grooves.",
    "Screwdriver handles, electrical plugs, and threaded bushings in housings.",
    "Loading the inserts costs time. Metal and plastic shrink differently, so the plastic around the insert can crack.",
  ],
  rim: [
    "Two liquids are mixed, injected into a mould and react there to a solid plastic.",
    "The streams hit each other at high speed in a small mixing head. The thin liquid fills the mould at low pressure and hardens in the mould, sometimes foaming.",
    "Car bumpers and spoilers, housings and refrigerator insulation of polyurethane.",
    "The ratio of the liquids must be exact, and the reaction takes longer than cooling. Moulds and clamping units are cheap because the pressure is low.",
  ],
  injection_blow: [
    "A small preform is injection-moulded first and then blown to a bottle.",
    "The melt is injected around a core pin and gets a finished neck. The pin carries the hot preform to the blow mould, air blows it up, and at the third station it is stripped off.",
    "Medicine bottles, cosmetic jars and other small bottles with exact necks.",
    "Two moulds are needed, and handles are not possible. There is no scrap and no pinch line.",
  ],
  rotomolding: [
    "Plastic powder melts in a slowly turning mould and coats its wall.",
    "The closed mould turns around two axes in an oven. The powder sticks to the hot wall and melts layer by layer. The mould keeps turning while it is cooled, then the hollow part is taken out.",
    "Water tanks, kayaks, playground slides and large containers.",
    "One cycle takes many minutes, and few plastics are suitable. The parts are free of stress, and the moulds are simple and cheap.",
  ],
  tube_coextrusion: [
    "Plastic tubes are extruded over a mandrel; with several extruders, layers of different plastics are combined.",
    "Thin legs hold the mandrel in the die. The melt flows around them and joins again. Air inside keeps the tube open while it is sized and cooled.",
    "Water pipes, medical tubes, fuel lines and packaging with barrier layers.",
    "The joints behind the legs can remain visible or weak. Layers must stick to each other and flow in a similar way.",
  ],
  transfer_molding: [
    "A thermoset is softened in a chamber and then pressed into the closed, hot mould.",
    "The preheated charge lies in the pot. A plunger pushes it through runners into the cavities, where it cures. The mould is already closed, so there is little flash.",
    "Electronic chips in their black housings, plugs, and parts with delicate inserts.",
    "Material in pot and runners is cured and lost, and the mould costs more than one for compression moulding.",
  ],
  calendering: [
    "Warm plastic is rolled to a sheet between several heated rolls.",
    "The soft mass passes one gap after the other, each narrower. The last gap sets the thickness, then the sheet is cooled and wound up.",
    "PVC film, floor coverings, artificial leather and rubber sheets.",
    "The plant is large and expensive and pays only for large amounts. Bending of the rolls must be corrected to keep the thickness even.",
  ],
  potting: [
    "Liquid resin is poured into a mould or around a component and hardens there without pressure.",
    "Resin and hardener are mixed, freed of air and poured. The chemical reaction makes a solid block. In potting the housing stays; in encapsulation the component is only covered.",
    "Coils, sensors, circuit boards, lenses and decorative pieces.",
    "Air bubbles, shrinkage and heat of reaction can cause defects, and curing takes long. A potted device can hardly be repaired.",
  ],
  fiber_spinning: [
    "Molten polymer is pressed through tiny holes and becomes thread.",
    "A pump pushes the melt through a spinneret. The fine jets cool in air and are drawn to several times their length, which aligns the molecules and makes the fibre strong.",
    "Polyester and nylon for clothing, carpets, ropes and tyre cord.",
    "The melt must be very clean, because a particle breaks the thread. Polymers that decompose before melting must be spun from a solution.",
  ],
  prepreg_smc: [
    "Fibres that already contain resin are prepared as tape or sheet for later moulding.",
    "For prepreg, parallel fibres are soaked with resin and rolled between release films. For SMC, chopped fibres fall onto a film with resin paste, are covered and pressed together.",
    "Prepreg for aircraft and sports equipment; SMC for car panels and electrical boxes.",
    "Prepreg must be stored cold and used within a limited time. The even fibre content is paid for with a higher price.",
  ],
  hand_layup: [
    "Fibre mats and resin are placed in an open mould by hand or sprayed in.",
    "The mould gets a release agent and a gel coat. Mats are laid in and soaked with resin, or a gun sprays chopped fibres with resin. Rollers press out the air, and the part cures at room temperature.",
    "Boat hulls, pools, rotor blades and prototypes.",
    "Much manual work, and quality depends on the worker. Only one side is smooth, the fibre content is low, and the vapours require ventilation.",
  ],
  vacuum_bag: [
    "A laid-up composite is covered with a sealed film and pressed together while it cures.",
    "The air under the bag is pumped out, so the outside air presses the layers together and draws out bubbles and excess resin. A pressure bag or an autoclave adds pressure and heat.",
    "Wings, fuselage parts, racing cars and bicycle frames of carbon fibre.",
    "Slow, with much manual work and material that is thrown away. An autoclave is expensive and limits the size.",
  ],
  filament_winding: [
    "Fibres soaked in resin are wound onto a turning core.",
    "A carriage moves along the core and lays the fibres at a chosen angle. Turning speed and carriage speed set the angle. After curing, the core is removed or stays inside.",
    "Gas bottles, pipes, tanks, rocket cases and drive shafts.",
    "Only convex, mostly round shapes, because the fibre must stay under tension. The outer surface is rough, and removing the core can be difficult.",
  ],
  pultrusion: [
    "Fibres are pulled through resin and a heated die and leave as an endless profile.",
    "Pullers draw the fibres from spools through the resin. The heated die shapes the profile and cures it. A saw that moves along cuts it to length.",
    "Ladder rails, tool handles, beams, and rods for insulators.",
    "Only constant cross-sections. Strength is high along the profile and low across it, and the speed is limited by curing.",
  ],
};

export const additive: AboutModule = {
  fff: [
    "A plastic thread is melted and laid down line by line, until the part is built up in layers. The process is also known as FDM.",
    "Gears push the filament into a hot nozzle. The head follows the contours of the layer and fills the inside with a pattern. Then the platform or head moves by one layer, and the next layer bonds to the last one.",
    "Prototypes, fixtures, spare parts and models; the most common 3D printer.",
    "Slow, with visible steps. The part is weaker between the layers, and overhangs of more than about 45° need supports that are removed later.",
  ],
  lpbf: [
    "A laser fuses thin layers of powder, one on top of the other, to a solid part. For metals it is called SLM, for plastics SLS.",
    "A blade spreads a layer of powder. The laser scans the cross-section and melts or sinters it, the platform sinks by one layer, and the next powder follows. The chamber is filled with protective gas.",
    "Implants, turbine and aircraft parts, cooling channels in moulds, and light lattice structures.",
    "Machine and powder are expensive and the building takes hours. Metal parts need supports against warping, heat treatment and often machining; powder that is trapped inside must be removed.",
  ],
};
