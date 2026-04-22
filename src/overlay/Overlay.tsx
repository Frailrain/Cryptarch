export function Overlay() {
  return (
    <div className="w-[400px] h-[140px] p-4 flex items-center">
      <div className="w-full h-full bg-black/80 rounded-lg border border-amber-500/40 shadow-xl px-4 py-3 flex flex-col justify-center">
        <div className="text-amber-400 text-xs uppercase tracking-widest mb-1">
          Cryptarch
        </div>
        <div className="text-white text-base font-semibold">
          Overlay — scaffold test
        </div>
        <div className="text-gray-400 text-xs mt-1">
          Real notification UI arrives in Brief #3.
        </div>
      </div>
    </div>
  );
}
