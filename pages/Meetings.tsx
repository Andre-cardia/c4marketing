import React, { useEffect, useState } from 'react';
import { type Booking, upcomingBookings, cancelBooking } from '../lib/teamCalendar';
import { Calendar, Clock, User, Video, Loader2, RefreshCw, Plus, X, Trash2 } from 'lucide-react';
import { useUserRole } from '../lib/UserRoleContext';
import Cal from "@calcom/embed-react";

const Meetings: React.FC = () => {
    const { userRole, loading: roleLoading } = useUserRole();
    const [isSchedulingModalOpen, setIsSchedulingModalOpen] = useState(false);
    const [bookings, setBookings] = useState<Booking[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const cleanCalLink = "grupo-c4/reuniao-grupo-c4";

    useEffect(() => {
        fetchBookings();
    }, []);

    const handleScheduleClick = () => {
        setIsSchedulingModalOpen(true);
    };

    const handleCancelBooking = async (bookingUid: string) => {
        if (!confirm('Tem certeza que deseja cancelar esta reunião?')) return;

        try {
            await cancelBooking(bookingUid);
            fetchBookings();
        } catch (err) {
            console.error('Error cancelling booking:', err);
            alert('Erro ao cancelar reunião. Tente novamente.');
        }
    };

    const fetchBookings = async () => {
        setLoading(true);
        setError(null);
        try {
            setBookings(await upcomingBookings());
        } catch (err: any) {
            console.error('Error fetching bookings:', err);
            setError('Erro ao carregar a agenda. Verifique sua conexão.');
        } finally {
            setLoading(false);
        }
    };

    const formatDate = (dateString: string) => {
        const date = new Date(dateString);
        return new Intl.DateTimeFormat('pt-BR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        }).format(date);
    };

    const formatTime = (dateString: string) => {
        const date = new Date(dateString);
        return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    };

    return (
        <div className="space-y-8">
            <div className="flex flex-col md:flex-row justify-between items-end md:items-center mb-8 gap-4">
                <div>
                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <Calendar className="text-brand-coral" /> Agenda da Equipe
                    </h2>
                    <p className="text-slate-500 dark:text-slate-400 text-sm">Próximas reuniões agendadas via Cal.com</p>
                </div>
                <div className="flex items-center gap-3">
                    {!roleLoading && userRole === 'gestor' && (
                        <button
                            onClick={handleScheduleClick}
                            disabled={!cleanCalLink}
                            className={`flex items-center gap-2 px-6 py-2.5 font-bold rounded-c4 transition-all shadow-lg shadow-brand-dark/10 ${!cleanCalLink ? 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed text-slate-500' : 'bg-brand-dark hover:bg-slate-800 text-white'}`}
                        >
                            <Plus size={20} /> Agendar Reunião Interna
                        </button>
                    )}
                    <button
                        onClick={fetchBookings}
                        className="p-2.5 bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 hover:bg-slate-50 dark:hover:bg-neutral-800 rounded-c4 transition-colors text-slate-500 shadow-sm"
                    >
                        <RefreshCw size={20} className={loading ? "animate-spin" : ""} />
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="p-12 text-center text-slate-400 flex flex-col items-center gap-3">
                    <Loader2 className="animate-spin w-8 h-8 text-brand-coral" />
                    <p>Sincronizando com Cal.com...</p>
                </div>
            ) : error ? (
                <div className="p-8 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-c4 text-center text-red-600 dark:text-red-400">
                    <p>{error}</p>
                    <button onClick={fetchBookings} className="mt-4 text-sm underline font-bold">Tentar Novamente</button>
                </div>
            ) : bookings.length === 0 ? (
                <div className="p-12 text-center text-slate-400 bg-white dark:bg-neutral-900 rounded-c4 border border-slate-200 dark:border-neutral-800">
                    <Calendar className="w-12 h-12 mb-4 mx-auto opacity-20" />
                    <p>Nenhuma reunião agendada para os próximos dias.</p>
                </div>
            ) : (
                <div className="grid gap-4">
                    {bookings.map((booking) => (
                        <div key={booking.id} className="bg-white dark:bg-neutral-900 p-6 rounded-c4 border border-slate-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-all flex flex-col md:flex-row md:items-center justify-between gap-6">
                            <div className="flex flex-col md:w-48 flex-shrink-0 border-l-4 border-brand-coral pl-4">
                                <span className="text-xs font-bold text-slate-500 uppercase">{formatDate(booking.startTime)}</span>
                                <div className="flex items-center gap-2 text-xl font-bold text-slate-800 dark:text-white mt-1">
                                    <Clock size={20} className="text-brand-coral" />
                                    {formatTime(booking.startTime)} - {formatTime(booking.endTime)}
                                </div>
                            </div>

                            <div className="flex-1">
                                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">{booking.title}</h3>
                                <p className="text-sm text-slate-500 dark:text-slate-400 line-clamp-2">{booking.description}</p>
                                <div className="flex flex-wrap gap-4 mt-4">
                                    {booking.attendees && booking.attendees.map((attendee, idx) => (
                                        <div key={idx} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-neutral-800 px-3 py-1 rounded-full">
                                            <User size={14} />
                                            <span className="font-medium">{attendee.name}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="flex items-center gap-3">
                                {booking.status === 'CANCELLED' ? (
                                    <span className="px-4 py-2 bg-red-100 text-red-600 rounded-c4 font-bold text-sm">Cancelado</span>
                                ) : (
                                    <>
                                        {booking.meetingUrl && (
                                            <a
                                                href={booking.meetingUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="px-5 py-2.5 bg-brand-coral hover:bg-red-500 text-white font-bold rounded-c4 flex items-center gap-2 transition-colors shadow-lg shadow-brand-coral/20"
                                            >
                                                <Video size={18} /> Entrar
                                            </a>
                                        )}
                                        <button
                                            onClick={() => handleCancelBooking(booking.uid)}
                                            className="px-4 py-2.5 bg-slate-100 hover:bg-red-100 dark:bg-neutral-800 dark:hover:bg-red-900/30 text-slate-600 hover:text-red-600 dark:text-slate-300 dark:hover:text-red-400 font-bold rounded-c4 flex items-center gap-2 transition-colors border border-slate-200 dark:border-neutral-800"
                                        >
                                            <Trash2 size={18} /> Cancelar
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {isSchedulingModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                    <div className="bg-white dark:bg-neutral-900 w-full h-[90vh] max-w-5xl rounded-c4 overflow-hidden flex flex-col shadow-2xl relative">
                        <div className="p-4 border-b border-slate-100 dark:border-neutral-800 flex justify-between items-center bg-white dark:bg-neutral-900 z-10">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-brand-coral/10 rounded-lg text-brand-coral">
                                    <Calendar size={20} />
                                </div>
                                <div>
                                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">Agendar Reunião</h2>
                                    <p className="text-xs text-slate-500">Reunião Interna ({cleanCalLink})</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setIsSchedulingModalOpen(false)}
                                className="p-2 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-full text-slate-400 transition-colors"
                            >
                                <X size={24} />
                            </button>
                        </div>
                        <div className="flex-1 w-full h-full overflow-hidden bg-white dark:bg-neutral-900">
                            <Cal
                                calLink={cleanCalLink}
                                style={{ width: "100%", height: "100%", overflow: "scroll" }}
                                config={{
                                    layout: cleanCalLink.includes('/') ? 'month_view' : 'column_view',
                                    theme: 'auto'
                                }}
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Meetings;
