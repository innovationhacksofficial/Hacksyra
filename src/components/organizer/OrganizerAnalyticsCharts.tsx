"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function OrganizerAnalyticsCharts({
  dailyTrend,
  eventBreakdown,
}: {
  dailyTrend: { day: string; count: number }[];
  eventBreakdown: { name: string; registrations: number; submissions: number }[];
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-base text-slate-900">Registrations Over Time</h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailyTrend.length ? dailyTrend : [{ day: "Today", count: 0 }]}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#64748B" }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
              <Tooltip />
              <Area type="monotone" dataKey="count" stroke="#1565D8" fill="#DCEAFF" strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-base text-slate-900">Registrations vs Submissions by Event</h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={eventBreakdown}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748B" }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
              <Tooltip />
              <Bar dataKey="registrations" fill="#1565D8" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="submissions" fill="#10B981" radius={[6, 6, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
