# 15.4 second pair

C-fleet branch c/fleet-15-4. See assets/models/CREDITS-fleet.md for the CC0
source. New traffic types are appended to retain current network indices. Three
percentage points each from sedan and SUV keep the population constant. Door pivots
and wheel spacing follow the source transforms. Luxury Sedan has smoother, quicker
handling, Off-road SUV lower top speed and higher mass. Verify check:fleet,
check:model, check:seats, check:trafficglass, check:changed and full GitHub suite.
The model gate found front passenger shoulders peeking through both new bodies in
the initial fit. Updated nominal seat heights passed the model test on both sides.
No live release yet. Before merging 35.1 add luxury and trail to the value table
once this pair is on main. Keep old model indices stable.
