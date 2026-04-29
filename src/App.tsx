import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Trash2, 
  Download, 
  Save, 
  Calendar, 
  User as UserIcon, 
  Wallet, 
  TrendingUp, 
  ShoppingBag, 
  History as HistoryIcon,
  CheckCircle2,
  LogIn,
  LogOut,
  Loader2
} from 'lucide-react';
import html2canvas from 'html2canvas';

// --- Firebase ---
import { auth, db } from './lib/firebase';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  serverTimestamp,
  Timestamp
} from 'firebase/firestore';

// --- Types ---
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- Types ---
interface MenuItem {
  name: string;
  price: number;
  qty: number;
}

interface ExpenseItem {
  id: string;
  name: string;
  qty: number;
  price: number;
}

interface HistoryReport {
  id: string;
  tgl: string;
  omzet: number;
  laba: number;
  sisa: number;
  createdAt: any;
}

const DEFAULT_MENU: MenuItem[] = [
  { name: "Teh 16 oz", price: 3000, qty: 0 },
  { name: "Teh 12 oz", price: 2000, qty: 0 },
  { name: "Teh 10 oz", price: 1000, qty: 0 },
  { name: "Beng beng", price: 5000, qty: 0 },
  { name: "Nutrisari", price: 3000, qty: 0 },
  { name: "Matcha", price: 5000, qty: 0 },
  { name: "Thai tea", price: 5000, qty: 0 },
  { name: "Good day", price: 5000, qty: 0 }
];

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [employee, setEmployee] = useState('');
  const [initialCapital, setInitialCapital] = useState(150000);
  const [menuItems, setMenuItems] = useState<MenuItem[]>(DEFAULT_MENU);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([
    { id: '1', name: 'Es', qty: 0, price: 0 },
    { id: '2', name: 'Galon', qty: 0, price: 0 },
    { id: '3', name: 'Gas', qty: 0, price: 0 },
  ]);
  const [history, setHistory] = useState<HistoryReport[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [showToast, setShowToast] = useState(false);

  const captureRef = useRef<HTMLDivElement>(null);

  // --- Auth State ---
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
      if (u) setEmployee(u.displayName || '');
    });
    return unsubscribe;
  }, []);

  // --- Sync History from Firebase ---
  useEffect(() => {
    if (!user) {
      setHistory([]);
      return;
    }

    const path = 'reports';
    const q = query(
      collection(db, path),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as HistoryReport[];
      setHistory(docs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    });

    return unsubscribe;
  }, [user]);

  const login = () => {
    const provider = new GoogleAuthProvider();
    signInWithPopup(auth, provider).catch(console.error);
  };

  const logout = () => signOut(auth);

  // --- Calculations ---
  const totalOmzet = useMemo(() => 
    menuItems.reduce((acc, item) => acc + (item.qty * item.price), 0)
  , [menuItems]);

  const totalExpenses = useMemo(() => 
    expenses.reduce((acc, item) => acc + (item.qty * item.price), 0)
  , [expenses]);

  const netProfit = totalOmzet - totalExpenses;
  const remainingCapital = initialCapital - totalExpenses;

  // --- Handlers ---
  const updateMenuQty = (index: number, val: string) => {
    const newItems = [...menuItems];
    newItems[index].qty = parseInt(val) || 0;
    setMenuItems(newItems);
  };

  const addExpense = (label = "") => {
    setExpenses([...expenses, { id: crypto.randomUUID(), name: label, qty: 0, price: 0 }]);
  };

  const updateExpense = (id: string, field: keyof ExpenseItem, val: string) => {
    setExpenses(prev => prev.map(item => {
      if (item.id === id) {
        return {
          ...item,
          [field]: field === 'name' ? val : (parseFloat(val) || 0)
        };
      }
      return item;
    }));
  };

  const removeExpense = (id: string) => {
    setExpenses(prev => prev.filter(i => i.id !== id));
  };

  const saveData = async () => {
    if (!user) return;
    
    const path = 'reports';
    try {
      await addDoc(collection(db, path), {
        userId: user.uid,
        tgl: date,
        employee,
        initialCapital,
        totalOmzet,
        totalExpenses,
        netProfit,
        remainingCapital,
        createdAt: serverTimestamp(),
      });

      setShowToast(true);
      setTimeout(() => setShowToast(false), 2000);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const exportToImage = async () => {
    if (!captureRef.current) return;
    setIsExporting(true);
    // Tiny delay to ensure classes are applied
    await new Promise(r => setTimeout(r, 100));

    try {
      const canvas = await html2canvas(captureRef.current, {
        scale: 3,
        useCORS: true,
        backgroundColor: "#ffffff",
      });
      
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `NotaLab-${date}.png`;
        link.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error("Export failed", err);
    } finally {
      setIsExporting(false);
    }
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(val);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-slate-50">
        <Loader2 className="animate-spin text-slate-400 mb-4" size={32} />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Loading...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-slate-50">
        <div className="max-w-xs w-full text-center space-y-8">
          <div className="size-20 bg-black rounded-3xl mx-auto flex items-center justify-center text-white shadow-2xl">
            <TrendingUp size={40} />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold tracking-tighter mb-2 font-mono">NOTALAB</h1>
            <p className="text-sm text-slate-500 font-medium">Digital Sales & Profit Reporting Station</p>
          </div>
          <button 
            onClick={login}
            className="w-full bg-white border-2 border-black py-4 px-6 rounded-2xl font-bold flex items-center justify-center gap-3 shadow-lg hover:bg-slate-50 transition-all active:scale-95"
          >
            <LogIn size={20} />
            Login dengan Google
          </button>
          <p className="text-[10px] text-slate-400 font-medium uppercase tracking-[0.2em]">Secure Cloud Storage Enabled</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen pb-32 font-sans transition-colors duration-200 ${isExporting ? 'exporting overflow-hidden' : ''}`}>
      {/* Header (Hidden on export) */}
      {!isExporting && (
        <header className="max-w-md mx-auto pt-8 px-6 mb-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight font-mono">NOTALAB</h1>
              <p className="text-xs text-slate-400 font-medium uppercase tracking-widest mt-1">Digital Report Station</p>
            </div>
            <button 
              onClick={logout}
              className="size-10 bg-white border border-slate-200 rounded-full flex items-center justify-center text-slate-400 hover:text-red-500 hover:border-red-100 transition-all shadow-sm"
              title="Logout"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
      )}

      <main className="max-w-md mx-auto px-4">
        {/* Receipt Area */}
        <div 
          ref={captureRef}
          className={`bg-white border-2 border-black p-6 relative shadow-sm ${isExporting ? 'm-0' : 'receipt-shadow'}`}
        >
          {/* Internal Border (Classic Receipt Look) */}
          <div className="absolute inset-1 border border-black/10 pointer-events-none" />

          {/* Report Title */}
          <div className="text-center mb-8">
            <h2 className="text-xl font-bold uppercase font-mono tracking-widest">Laporan Penjualan</h2>
            <div className="h-0.5 bg-black w-full mt-2" />
          </div>

          {/* Header Data */}
          <div className="grid grid-cols-2 gap-y-4 mb-8">
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                <Calendar size={10} /> Tanggal
              </label>
              <input 
                type="date" 
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full text-xs font-bold bg-transparent border-dashed border-b border-black/10 focus:border-black transition-colors"
              />
            </div>
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                <UserIcon size={10} /> Karyawan
              </label>
              <input 
                type="text" 
                placeholder="Nama..."
                value={employee}
                onChange={e => setEmployee(e.target.value)}
                className="w-full text-xs bg-transparent border-dashed border-b border-black/10 focus:border-black transition-colors"
              />
            </div>
            <div className="col-span-2 space-y-1">
              <label className="flex items-center gap-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                <Wallet size={10} /> Modal Awal (Rp)
              </label>
              <input 
                type="number" 
                value={initialCapital}
                onChange={e => setInitialCapital(parseFloat(e.target.value) || 0)}
                className="w-full text-sm font-bold bg-transparent border-dashed border-b border-black/10 focus:border-black transition-colors"
              />
            </div>
          </div>

          <div className="border-t border-black/20 border-dashed mb-6" />

          {/* Sales Section */}
          <section className="mb-8">
            <header className="flex items-center gap-2 mb-5">
              <ShoppingBag size={14} className="text-slate-400" />
              <h3 className="text-[10px] font-bold font-mono border-b-2 border-black/20 pb-0.5 uppercase tracking-wider">Items Terjual</h3>
            </header>
            
            <div className="space-y-4">
              {menuItems.map((item, i) => (
                <div key={item.name} className="flex items-center justify-between group">
                  <div className="flex-1">
                    <p className="text-xs font-bold uppercase tracking-tight">{item.name}</p>
                    <p className="text-[9px] text-slate-400 font-mono">@{item.price.toLocaleString('id-ID')}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <input 
                      type="number" 
                      value={item.qty === 0 ? '' : item.qty}
                      placeholder="0"
                      onChange={e => updateMenuQty(i, e.target.value)}
                      className="w-10 text-center font-bold text-xs bg-slate-50 rounded py-1 border border-transparent focus:border-black/20 focus:bg-white transition-all"
                    />
                    <span className="w-20 text-right font-mono font-bold text-xs text-slate-800">
                      {(item.qty * item.price).toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 pt-3 border-t-2 border-black flex justify-between items-baseline">
              <span className="font-mono font-bold text-xs uppercase tracking-widest text-slate-400">Total Omzet</span>
              <span className="text-lg font-bold font-mono tracking-tight">{formatCurrency(totalOmzet)}</span>
            </div>
          </section>

          {/* Expenses Section */}
          <section className="mb-8">
            <header className="flex justify-between items-center mb-5">
              <div className="flex items-center gap-2">
                <ShoppingBag size={14} className="text-slate-400 rotate-180" />
                <h3 className="text-[10px] font-bold font-mono border-b-2 border-black/20 pb-0.5 uppercase tracking-wider">Pengeluaran</h3>
              </div>
              <button 
                onClick={() => addExpense()}
                className="no-export p-1 hover:bg-slate-100 rounded-full transition-colors"
                title="Tambah Item Belanja"
              >
                <Plus size={14} />
              </button>
            </header>

            <div className="space-y-3">
              {expenses.map((item) => (
                <div key={item.id} className="flex items-center gap-2 group animate-in fade-in slide-in-from-left-2 duration-300">
                  <input 
                    type="text" 
                    value={item.name}
                    placeholder="Nama Item..."
                    onChange={e => updateExpense(item.id, 'name', e.target.value)}
                    className="flex-1 text-[11px] font-bold bg-transparent border-b border-black/5 hover:border-black/20 focus:border-black transition-colors"
                  />
                  <div className="flex items-center gap-1.5">
                    <input 
                      type="number" 
                      value={item.qty || ''}
                      placeholder="qty"
                      onChange={e => updateExpense(item.id, 'qty', e.target.value)}
                      className="w-8 text-center text-[11px] bg-slate-50 rounded py-0.5 focus:bg-white"
                    />
                    <span className="text-[9px] text-slate-300">x</span>
                    <input 
                      type="number" 
                      value={item.price || ''}
                      placeholder="harga"
                      onChange={e => updateExpense(item.id, 'price', e.target.value)}
                      className="w-16 text-right text-[11px] font-bold bg-transparent border-b border-black/5 focus:border-black transition-colors"
                    />
                    <button 
                      onClick={() => removeExpense(item.id)}
                      className="no-export text-slate-300 hover:text-red-500 transition-colors ml-1"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-2 border-t border-dashed border-black/20 flex justify-between items-center text-red-600">
              <span className="font-mono text-[10px] uppercase font-bold tracking-widest opacity-60">Total Belanja</span>
              <span className="font-bold font-mono text-sm">-{formatCurrency(totalExpenses)}</span>
            </div>
          </section>

          {/* Recap Summary */}
          <div className="border-t-4 border-double border-black pt-5 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold font-mono tracking-tight uppercase">Laba Bersih</span>
              <span className={`text-xl font-bold font-mono ${netProfit < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                {formatCurrency(netProfit)}
              </span>
            </div>
            <div className="flex justify-between items-center opacity-60">
              <span className="text-[10px] font-bold uppercase tracking-wider">Sisa Modal</span>
              <span className="text-xs font-bold font-mono">{formatCurrency(remainingCapital)}</span>
            </div>
          </div>

          <div className="text-center mt-12">
            <p className="text-[7px] text-slate-300 uppercase tracking-[0.3em] font-medium italic">Verified Digital Receipt • NotaLab Intelligence</p>
          </div>
        </div>

        {/* History (Hidden on export) */}
        {!isExporting && history.length > 0 && (
          <section className="mt-12 mb-8 animate-in fade-in slide-up duration-700">
            <div className="flex items-center gap-2 mb-4 px-1">
              <HistoryIcon size={14} className="text-slate-400" />
              <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Riwayat Terakhir</h4>
            </div>
            <div className="space-y-3">
              {history.map((rep) => (
                <motion.div 
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  key={rep.id} 
                  className="bg-white p-3 rounded-xl border border-slate-200 flex justify-between items-center group hover:border-slate-400 transition-all cursor-default"
                >
                  <div className="space-y-1">
                    <p className="text-[9px] font-bold text-slate-400">{rep.tgl}</p>
                    <p className="text-[11px] font-bold text-slate-600">Omzet: <span className="font-mono">{formatCurrency(rep.omzet)}</span></p>
                  </div>
                  <div className="text-right">
                    <p className={`text-xs font-extrabold font-mono ${rep.laba < 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                      {formatCurrency(rep.laba)}
                    </p>
                    <p className="text-[9px] font-medium text-slate-400 uppercase tracking-widest">Profit</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Sticky Bottom Actions */}
      {!isExporting && (
        <div className="fixed bottom-0 left-0 right-0 p-6 bg-white/80 backdrop-blur-xl border-t border-slate-100 z-50 flex items-center justify-center gap-3">
          <div className="max-w-md w-full flex gap-3">
            <button 
              onClick={saveData}
              className="flex-1 bg-slate-900 text-white py-4 rounded-2xl font-bold text-sm shadow-xl shadow-slate-200 flex items-center justify-center gap-2 hover:bg-black active:scale-[0.98] transition-all"
            >
              <Save size={18} /> SIMPAN DATA
            </button>
            <button 
              onClick={exportToImage}
              className="px-5 bg-white border-2 border-slate-900 rounded-2xl flex items-center justify-center hover:bg-slate-50 active:scale-[0.98] transition-all"
              title="Unduh Gambar"
            >
              <Download size={20} className="text-slate-900" />
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      <AnimatePresence>
        {showToast && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-32 left-1/2 -translate-x-1/2 z-[60] bg-emerald-600 text-white px-4 py-2 rounded-full text-xs font-bold flex items-center gap-2 shadow-lg"
          >
            <CheckCircle2 size={14} /> Laporan Berhasil Disimpan
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`
        .receipt-shadow {
          box-shadow: 12px 12px 0px 0px rgba(0,0,0,0.05);
        }
      `}</style>
    </div>
  );
}

