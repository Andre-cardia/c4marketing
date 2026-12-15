import { supabase } from './supabase';

export interface Booking {
    id: number;
    uid: string;
    title: string;
    description: string;
    startTime: string;
    endTime: string;
    attendees: { name: string }[];
    status: string;
    meetingUrl: string;
}

export async function upcomingBookings(): Promise<Booking[]> {
    const { data, error } = await supabase.functions.invoke('team-calendar', { body: { action: 'list' } });
    if (error || !Array.isArray(data?.bookings)) throw new Error('Agenda indisponível.');
    return data.bookings;
}

export async function cancelBooking(uid: string) {
    const { data, error } = await supabase.functions.invoke('team-calendar', { body: { action: 'cancel', uid } });
    if (error || data?.cancelled !== true) throw new Error('Não foi possível cancelar a reunião.');
}
