# Driven axle

In Drivetrain, open Settings → Design → Driven axle. Saved cars without these settings use the solid axle.

| Setting | Values |
| --- | --- |
| `drive.settings.axle` | `solid` (default) or `locking` |
| `drive.settings.axleLocked` | `false` (open, default) or `true` (locked). Only applies to a locking differential. |

In Roll and Corner, an open differential gives both wheels the same torque. The axle can use twice the weaker
tire’s grip. A solid or locked axle can use the sum. All-wheel drive ties the axles together and adds their grip
after applying the same choice to each pair. Both wheels’ torque still passes through the last gear on landing.

| Compare metric | Meaning |
| --- | --- |
| `scrub` | Track divided by turn radius as a percentage. Open gives zero. All-wheel drive shows the larger value. This geometry adds no drag or yaw moment. |
| `axlemass` | One locking unit adds 2.1 kg over the solid shaft, and all-wheel drive counts a unit on each axle. Add 5 lb per unit to the vehicle weight yourself. |
| `diffcheck` | Tested torque divided by landing torque. Below 1× the landing torque exceeds the 2,400 N·m test load and gives a warning. The solid axle has no reading. |

The CAD design uses 16 and 10 tooth bevel gears inside a 48 tooth gear. Its mass includes the case,
lock and servo. The weakest part, a housing, reached a factor of 1.3 on yield in a linear static test. The test excluded
the bolts, bearings, locking collar and fitted case. The schematic gearbox case can overlap the 94 mm housing.
