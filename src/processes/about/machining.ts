import type { AboutModule } from './types';

export const machining: AboutModule = {
  turning: [
    "The workpiece rotates while a tool moves along it and removes a chip; the result is a cylinder.",
    "The spindle gives the cutting speed, the feed moves the tool a fixed distance per turn, and the depth of cut sets how much the radius becomes smaller. The metal is sheared in front of the edge and flows over the tool as a chip.",
    "Shafts, pins, bushings and practically all round parts, on lathes and turning centres.",
    "Only surfaces of revolution. Long, thin parts bend away from the tool and need a tailstock or steady rest. Heat and wear limit the cutting speed.",
  ],
  passes: [
    "Turning in several cuts: first quickly and roughly, then a light cut for size and surface.",
    "Roughing uses a large feed and depth to remove most of the material. Finishing uses a small feed, a small depth and often a higher speed. The diameter becomes smaller with every pass.",
    "The usual way to make accurate shafts from bar, castings or forgings.",
    "Roughing is limited by power and stiffness, finishing by surface quality. Every pass needs an approach and a return, which costs time.",
  ],
  taper: [
    "Turning of a cone instead of a cylinder.",
    "The tool moves along the axis and at the same time across it. At a constant spindle speed the cutting speed changes with the diameter.",
    "Morse tapers of tools, conical seats, valve parts and shaft ends.",
    "The tool must stand exactly at centre height, or the cone becomes curved. Small errors of the angle spoil the fit.",
  ],
  facing: [
    "The tool moves across the end of the rotating workpiece and makes it flat.",
    "The feed is radial. At constant spindle speed the cutting speed falls from the edge to zero in the centre, so modern lathes raise the spindle speed on the way in.",
    "Square ends, exact lengths and flat sealing surfaces.",
    "In the centre the tool no longer cuts but squeezes. A tool that is not at centre height leaves a small stub.",
  ],
  grooving: [
    "A narrow tool is pushed straight into the rotating workpiece, for a groove or to cut the part off.",
    "The full width of the edge cuts at the same time, and the chip has to leave through the narrow slot. For cutting off, the tool goes to the centre.",
    "Grooves for retaining rings and seals, thread run-outs, and separating parts from bar.",
    "The thin tool vibrates and breaks easily. Chips can jam in a deep groove, so coolant and low feed are needed.",
  ],
  threading: [
    "A pointed tool cuts a screw thread on the lathe.",
    "The tool moves exactly one pitch per turn, so its path is a helix. The thread is too deep for one cut; it is made in several passes that follow the same line, each going a little deeper.",
    "Threads of any size and pitch, special threads, and threads close to a shoulder.",
    "It is slower than dies or thread rolling. Feed and spindle must stay synchronised, and the end of the thread needs a groove for the tool to run out.",
  ],
  boring: [
    "An existing hole is made larger and more accurate with a single-point tool.",
    "The workpiece turns, and a bar carries the tool into the hole. Because the tool follows the axis of the machine, it also corrects a hole that is not straight or not centred.",
    "Bearing seats, cylinders and accurate holes that are too large for drills.",
    "The bar is long and thin, so it bends and vibrates. Deep, narrow holes are therefore difficult.",
  ],
  drilling: [
    "A twist drill makes a round hole in solid material.",
    "The drill turns and is fed along its axis. Its two lips cut, and the helical flutes carry the chips out and the coolant in. At the centre the chisel edge does not cut but squeezes, which causes most of the thrust.",
    "The most common machining operation: holes for screws, pins and pipes.",
    "The hole is slightly larger than the drill and not very exact, so it is often reamed or bored. Deep holes need pauses to clear the chips, and a drill can wander at the start.",
  ],
  milling: [
    "A cylindrical cutter with teeth on its circumference machines a flat surface; its axis lies parallel to the surface.",
    "The cutter turns while the table moves the work. Each tooth takes a chip shaped like a comma. In up milling the chip starts thin and becomes thick; in climb milling it starts thick.",
    "Wide flat surfaces and, with shaped cutters, profiles.",
    "The teeth enter and leave all the time, so the force pulsates. Climb milling gives a better surface but needs a machine without play in the feed.",
  ],
  end_milling: [
    "A cutter with teeth on its side and end machines the side of a part.",
    "The cutter stands upright and removes a layer of a given width and depth with its circumference, while the table moves along the edge.",
    "Edges, contours, steps and pockets in moulds, aircraft parts and machine parts.",
    "A long, thin cutter bends away, so the wall is not exactly straight. Small cuts at high speed reduce this error.",
  ],
  face_milling: [
    "A large cutter with several inserts makes a flat surface; its axis is perpendicular to the surface.",
    "Many teeth cut at the same time on the circumference, and their end edges smooth the surface behind them. The cutter is often wider than the part, so one pass is enough.",
    "Flat faces of engine blocks, housings and plates, with high output.",
    "It needs a stiff machine with much power. If one insert stands out, it leaves marks on the surface.",
  ],
  broaching: [
    "A long tool with many teeth is pulled once through or over the work and finishes the shape in one stroke.",
    "Every tooth is a little higher than the one before, so each removes a thin layer. The first teeth rough, the last ones finish. The rise per tooth takes the place of the feed.",
    "Keyways, splines, square holes and turbine-disc slots in series.",
    "The broach is expensive and made for one shape only. The surface must be reachable in a straight line, and the force is high.",
  ],
  economics: [
    "The search for the best cutting speed, and the roughness that feed and tool nose leave.",
    "A higher speed shortens the cut but wears the tool faster, so more tool changes are needed. The speed for the lowest cost and the speed for the highest output lie at different points. The ideal roughness grows with the square of the feed and falls with the nose radius.",
    "Planning of series production and quotations.",
    "The result depends on the Taylor constants C and n, which hold only for one tool, one material and one range. Real surfaces are rougher because of vibration and built-up edges.",
  ],
};

export const machx: AboutModule = {
  profiling: [
    "Turning along a curved line instead of a straight one.",
    "The computer control moves the tool along and across at the same time, so that its tip follows the contour of the part.",
    "Handles, nozzles, rolls and all parts with curves and fillets.",
    "The tool must reach every slope without touching the work with its side. The chip changes with the angle of the contour.",
  ],
  form_tool: [
    "The tool has the shape of the part and is pushed straight into the rotating work.",
    "The whole edge cuts at the same time, and its profile is copied onto the part. Only one short radial movement is needed.",
    "Short profiles in large series, such as knobs, grooves and small rollers.",
    "The long edge causes high forces and vibration, so the width is limited. Every shape needs its own tool.",
  ],
  face_grooving: [
    "A ring-shaped groove is cut into the end face of a rotating part.",
    "A narrow tool is pushed in parallel to the axis. Its side must be curved, so that it does not rub on the outer wall of the groove.",
    "Grooves for O-rings and seals in flanges and covers.",
    "Chips are trapped in the ring, and the tool fits only a certain range of diameters.",
  ],
  knurling: [
    "A pattern of small ridges is pressed into a round surface.",
    "Two hardened wheels with teeth are pressed against the turning part and roll along it. The metal is displaced, not cut, so the diameter becomes slightly larger.",
    "Grips on handles, knobs and thumbscrews, and press fits.",
    "The high pressure can bend thin parts. If the circumference does not fit the pattern, the lines double.",
  ],
  hole_variants: [
    "Special drills for the shape of a hole: stepped, conical, very deep or only started.",
    "A counterbore makes a flat seat, a countersink a cone, a step drill two diameters at once. A centre drill gives the start, and a gun drill makes deep holes with coolant fed through the tool.",
    "Seats for screw heads, centres for the lathe, gun barrels and oil channels.",
    "Each tool fits only one shape or size. Deep drilling needs high coolant pressure and good guidance.",
  ],
  reaming: [
    "A tool with several straight or helical edges gives a drilled hole its exact size and a smooth surface.",
    "The hole is drilled a few tenths of a millimetre too small. The reamer turns slowly, takes off this thin layer and guides itself in the hole.",
    "Holes for dowel pins, bearings and fits.",
    "It follows the existing hole and cannot correct its position. Too little allowance rubs, too much spoils the surface.",
  ],
  tapping: [
    "A tap cuts an internal thread into a drilled hole.",
    "The tap looks like a screw with cutting flutes. It turns and advances one pitch per turn, then turns back out. The hole must be drilled to the smaller tap-drill diameter first.",
    "Threads in nuts, housings and plates.",
    "Taps break easily, especially in blind holes full of chips. The speed must be low, and good lubrication is needed.",
  ],
  end_milling: [
    "An end mill cuts a slot or a pocket with its circumference and its end.",
    "The cutter goes down into the material and then moves along. In a full slot half of the circumference is cutting; one side works in up milling and the other in climb milling.",
    "Keyways, pockets, slots and moulds.",
    "In deep slots the chips are cut again and the tool bends or breaks. Several shallow passes are safer.",
  ],
  form_milling: [
    "A milling cutter with a curved or angled profile copies its shape into the work.",
    "It works like slab milling, but the teeth have the outline of the groove. The profile is made in one pass.",
    "Rounded grooves and edges, guideways and gear teeth.",
    "The cutting speed differs along the profile. The cutter is expensive and must keep its profile when it is sharpened.",
  ],
  straddle: [
    "Two cutters on one arbor machine both sides of a part at the same time.",
    "A spacer between the cutters sets the distance exactly. The part passes between them, and both faces become parallel.",
    "Hexagons, flats on shafts and parts with two parallel faces, in series.",
    "The width is fixed by the spacer, and the long arbor bends under the double force.",
  ],
  slitting_saw: [
    "A thin disc cutter makes a narrow slot or cuts the part in two.",
    "The disc turns on a horizontal arbor. Its teeth are on the circumference, and its sides are ground slightly hollow so that they do not rub.",
    "Slots in screw heads and clamps, and cutting off.",
    "The disc breaks if it tilts or if the feed is too high. Chips must leave the narrow slot.",
  ],
  sawing: [
    "An endless toothed band cuts through material and loses only a thin slit.",
    "The band runs over two wheels and is pressed slowly into the work. The teeth are bent alternately to the left and right, so the slit is wider than the band and it does not jam.",
    "Cutting bars, tubes and plates to length, also contours.",
    "The cut is rough and not very exact. At least two teeth should always be in contact, so thin material needs fine teeth.",
  ],
  gear_shaping: [
    "Gear teeth are cut by a tool that is itself shaped like a gear.",
    "Cutter and blank turn together as if they were two meshing gears. At the same time the cutter moves up and down and cuts with each down stroke. The tooth shape is generated by the rolling motion.",
    "Internal gears, and gears close to a shoulder, where a hob has no space.",
    "Slower than hobbing, because the return stroke does not cut.",
  ],
  hobbing: [
    "Gear teeth are cut continuously by a worm-shaped cutter, the hob.",
    "The hob looks like a screw with cutting edges. Hob and blank turn in a fixed ratio: with one turn of a single-start hob the blank moves on by one tooth. The hob is slowly fed across the width.",
    "Spur and helical gears, worm wheels and splines; the most used method for gears.",
    "Internal gears are not possible, and the hob needs space beside a shoulder. Very accurate gears are ground afterwards.",
  ],
  rack_gear: [
    "Teeth are milled one after the other with a cutter that has the shape of the tooth gap.",
    "The cutter makes one gap over the whole width. Then the table or the dividing head moves the work by one tooth, and the next gap is cut.",
    "Racks, single gears and repairs on a normal milling machine.",
    "It is slow. The exact gap depends on the number of teeth, so one cutter fits a range of gears only approximately.",
  ],
  boring_mill: [
    "A lathe that stands upright: the heavy part lies on a rotating table.",
    "The table turns around a vertical axis, and the tools come from above and from the side. The weight presses the part onto the table and does not have to be clamped against falling.",
    "Large, heavy and short parts such as turbine housings, flanges and wheels.",
    "Not suitable for long shafts. The machine is large, and chips stay lying in the holes.",
  ],
};
