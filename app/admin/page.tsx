"use client";

import { useState } from "react";

interface DrawConfig {
  names: string[];
  drawAt: string;
  seed: number;
  prize: number;
}

// Convert a UK local date + time string to a UTC ISO string
function ukToUTC(date: string, time: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  const tempDate = new Date(Date.UTC(year, month - 1, day, hours, minutes));
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(tempDate);
  const lh = parseInt(parts.find((p) => p.type === "hour")!.value) % 24;
  const lm = parseInt(parts.find((p) => p.type === "minute")!.value);
  const offsetMs = ((hours * 60 + minutes) - (lh * 60 + lm)) * 60000;
  return new Date(tempDate.getTime() + offsetMs).toISOString();
}

const DEFAULT_NAMES = ["Paul", "Pete", "Gaz", "Jon", "Jay", "Mike", "Brad"];

export default function AdminPage() {
  const [names, setNames] = useState<string[]>(DEFAULT_NAMES);
  const [newName, setNewName] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [prize, setPrize] = useState("");
  const [generatedURL, setGeneratedURL] = useState("");
  const [copied, setCopied] = useState(false);

  const addName = () => {
    const n = newName.trim();
    if (!n || names.map((x) => x.toLowerCase()).includes(n.toLowerCase())) return;
    setNames([...names, n]);
    setNewName("");
  };

  const removeName = (name: string) => setNames(names.filter((n) => n !== name));

  const generate = () => {
    if (!date || !time || names.length < 2) return;
    const config: DrawConfig = {
      names,
      drawAt: ukToUTC(date, time),
      seed: Math.floor(Math.random() * 2147483647),
      prize: parseFloat(prize) || 0,
    };
    setGeneratedURL(`${window.location.origin}/?c=${btoa(JSON.stringify(config))}`);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(generatedURL);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const today = new Date().toISOString().split("T")[0];
  const expectedPrize = names.length * 5;

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-gray-950">
      <div className="w-full max-w-md">

        {/* Header */}
        <div className="text-center mb-8">
          <div className="text-4xl mb-2">🐱💰</div>
          <p className="text-purple-400 text-sm font-bold uppercase tracking-widest mb-1">Kitty Draw</p>
          <h1 className="text-3xl font-black text-white">Set Up Draw 🎟️</h1>
          <p className="text-gray-500 text-sm mt-2">5 tickets per person · £5 entry · winner takes the kitty</p>
        </div>

        {/* Participants */}
        <div className="bg-gray-900 rounded-2xl p-5 mb-4 border border-gray-800">
          <div className="flex justify-between items-center mb-4">
            <p className="text-gray-400 text-xs uppercase tracking-widest">Participants</p>
            <span className="text-gray-600 text-xs">{names.length} people · {names.length * 5} tickets</span>
          </div>
          <div className="flex flex-wrap gap-2 mb-4">
            {names.map((n) => (
              <span
                key={n}
                className="flex items-center gap-1 bg-purple-900/70 text-purple-200 text-sm font-bold px-3 py-1.5 rounded-full"
              >
                {n}
                <button
                  onClick={() => removeName(n)}
                  className="text-purple-400 hover:text-white ml-1 leading-none text-base"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Add a name..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addName()}
              className="flex-1 bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-purple-500"
            />
            <button
              onClick={addName}
              className="px-4 py-2.5 rounded-xl text-white font-bold text-sm hover:opacity-90"
              style={{ background: "linear-gradient(135deg,#7c3aed,#db2777)" }}
            >
              Add
            </button>
          </div>
        </div>

        {/* Date & Time */}
        <div className="bg-gray-900 rounded-2xl p-5 mb-4 border border-gray-800">
          <p className="text-gray-400 text-xs uppercase tracking-widest mb-4">
            Draw opens at <span className="text-gray-600 normal-case">(UK time)</span>
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-500 text-xs mb-1.5">Date</label>
              <input
                type="date"
                min={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-gray-500 text-xs mb-1.5">Time</label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-purple-500"
              />
            </div>
          </div>
        </div>

        {/* Prize */}
        <div className="bg-gray-900 rounded-2xl p-5 mb-4 border border-gray-800">
          <div className="flex justify-between items-center mb-4">
            <p className="text-gray-400 text-xs uppercase tracking-widest">Prize Money</p>
            <span className="text-gray-600 text-xs">Expected: £{expectedPrize}</span>
          </div>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-sm">£</span>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder={String(expectedPrize) + ".00"}
              value={prize}
              onChange={(e) => setPrize(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-xl pl-8 pr-4 py-2.5 text-white text-sm focus:outline-none focus:border-purple-500"
            />
          </div>
          <p className="text-gray-600 text-xs mt-2">
            {names.length} people × £5 = £{expectedPrize} pot
          </p>
        </div>

        {/* Generate */}
        <button
          onClick={generate}
          disabled={!date || !time || names.length < 2}
          className="w-full py-4 rounded-2xl text-white font-black text-lg mb-4 transition-transform hover:scale-105 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ background: "linear-gradient(135deg,#7c3aed,#db2777)" }}
        >
          Generate Draw Link 🎟️
        </button>

        {/* Generated URL */}
        {generatedURL && (
          <div className="bg-gray-900 rounded-2xl p-5 border border-purple-800">
            <p className="text-gray-400 text-xs uppercase tracking-widest mb-3">Share this link with everyone</p>
            <div className="bg-gray-800 rounded-xl p-3 mb-3 overflow-x-auto">
              <p className="text-purple-300 text-xs font-mono whitespace-nowrap">{generatedURL}</p>
            </div>
            <button
              onClick={copy}
              className="w-full py-3 rounded-xl text-white font-bold text-sm transition-all hover:opacity-90"
              style={{
                background: copied
                  ? "linear-gradient(135deg,#16a34a,#15803d)"
                  : "linear-gradient(135deg,#7c3aed,#db2777)",
              }}
            >
              {copied ? "✓ Copied to clipboard!" : "Copy Link"}
            </button>
            <p className="text-gray-600 text-xs text-center mt-3">
              Each person opens this link, enters their name, and reveals their 5 tickets
            </p>
          </div>
        )}

      </div>
    </main>
  );
}
