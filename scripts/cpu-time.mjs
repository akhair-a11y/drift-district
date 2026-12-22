// The game thread's CPU time, in ms: what a step or a frame costs to compute (for the timing checks).
//
// The timing checks read the wall clock (performance.now). Beside other checks, as in a CI shard's machine or a
// local run of several checks at once, the operating system hands the CPU to other processes in the middle of a
// frame, and that wait counted as the frame's own cost: 6 ms frames read 60 to 170 ms, a 25 µs physics step read
// 80 µs. The CPU time of this thread counts only the work the game did here (its own garbage collection included,
// other threads' work not, as in a browser), so the same limits measure the code, not how busy the machine is.
// Linux keeps a running thread's time in scheduler ticks (1 to 4 ms), so read it over a frame or a batch of steps,
// never a single short call. Without process.threadCpuUsage (Node before 22.19) it falls back to the wall clock.
const thread = typeof process.threadCpuUsage === "function";
export const cpuMs = thread ? () => { const u = process.threadCpuUsage(); return (u.user + u.system) / 1000; } : () => performance.now();
export const cpuClock = thread ? "thread CPU" : "wall clock";
