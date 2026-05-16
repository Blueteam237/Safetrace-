import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Shield, 
  Search, 
  Plus, 
  AlertTriangle, 
  FileText, 
  Languages, 
  MapPin, 
  User, 
  Calendar, 
  HeartPulse, 
  ChevronRight,
  TrendingUp,
  Clock,
  ExternalLink,
  MessageSquare,
  Globe,
  LogOut,
  LogIn,
  CheckCircle2,
  Package,
  Truck,
  Users
} from 'lucide-react';
import { 
  auth, 
  db, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  collection, 
  doc, 
  getDoc, 
  setDoc, 
  addDoc, 
  updateDoc, 
  query, 
  where, 
  onSnapshot,
  serverTimestamp,
  handleFirestoreError,
  OperationType
} from './lib/firebase';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';

interface StructuredData {
  full_name: string;
  age: number;
  sex: string;
  place_of_origin: string;
  current_shelter: string;
  vulnerability_score: number;
  priority_tier: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  scoring_reasoning: string;
  immediate_needs: string[];
  is_duplicate?: boolean;
  is_protection_risk?: boolean;
}

interface IDPRecord extends StructuredData {
  id: string;
  status: 'pending' | 'validated' | 'aid_allocated';
  english_summary: string;
  french_summary: string;
  pidgin_summary: string;
  createdAt: any;
  createdBy: string;
  updatedAt?: any;
}

interface UserProfile {
  uid: string;
  email: string;
  role: 'admin' | 'field_worker';
  displayName: string;
}

interface AidItem {
  id: string;
  type: string;
  name: string;
  quantity: number;
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  
  const [intakeText, setIntakeText] = useState('');
  const [intakeMode, setIntakeMode] = useState<'freeform' | 'structured'>('freeform');
  const [formData, setFormData] = useState({
    fullName: '',
    age: '',
    sex: 'male',
    origin: '',
    shelter: '',
    needs: ''
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [idpRecords, setIdpRecords] = useState<IDPRecord[]>([]);
  const [aidInventory, setAidInventory] = useState<AidItem[]>([]);
  const [summaryLang, setSummaryLang] = useState<'english' | 'french' | 'pidgin'>('english');
  const [selectedReport, setSelectedReport] = useState<IDPRecord | null>(null);
  const [activeTab, setActiveTab] = useState<'intake' | 'admin' | 'inventory'>('intake');
  const [appRole, setAppRole] = useState<'IDP' | 'NGO' | null>(null);

  // Auth & Profile Sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        if (userDoc.exists()) {
          setUserProfile(userDoc.data() as UserProfile);
        } else {
          // Default to field worker for new users
          const newProfile: UserProfile = {
            uid: user.uid,
            email: user.email || '',
            role: user.email === 'saexsab@gmail.com' ? 'admin' : 'field_worker', // Admin for user email
            displayName: user.displayName || 'Field Agent'
          };
          await setDoc(doc(db, 'users', user.uid), {
            ...newProfile,
            createdAt: serverTimestamp()
          });
          setUserProfile(newProfile);
        }
      } else {
        setUserProfile(null);
      }
      setLoading(false);
    });
    return unsub;
  }, []);

  // Real-time Data Listeners
  useEffect(() => {
    if (!currentUser) return;
    
    const q = query(collection(db, 'idps'));
    const unsubIdps = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as IDPRecord));
      setIdpRecords(docs.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'idps'));

    const unsubInventory = onSnapshot(collection(db, 'aid_inventory'), (snapshot) => {
      setAidInventory(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as AidItem)));
    });

    return () => { unsubIdps(); unsubInventory(); };
  }, [currentUser]);

  const seedInventory = async () => {
    if (userProfile?.role !== 'admin') return;
    const items = [
      { type: 'food', name: 'WFP Emergency Rations', quantity: 500 },
      { type: 'medical', name: 'First Aid Trauma Kits', quantity: 120 },
      { type: 'nfi', name: 'Dignity Kits (Female)', quantity: 300 },
      { type: 'shelter', name: 'Heavy Duty Tarpaulins', quantity: 250 },
      { type: 'protection', name: 'Child Protection Kits', quantity: 150 }
    ];
    for (const item of items) {
      await addDoc(collection(db, 'aid_inventory'), item);
    }
  };

  const handleLogin = () => signInWithPopup(auth, googleProvider);
  const handleLogout = () => signOut(auth);

  const handleAnalyze = async (manualData?: typeof formData) => {
    const textToAnalyze = manualData 
      ? `IDP Registration Form:
Name: ${manualData.fullName}
Age: ${manualData.age}
Sex: ${manualData.sex}
Origin: ${manualData.origin}
Current Shelter: ${manualData.shelter}
Immediate Needs: ${manualData.needs}`
      : intakeText;

    if (!textToAnalyze.trim() || !currentUser) return;
    
    setIsAnalyzing(true);
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          intakeText: textToAnalyze,
          existingIdps: idpRecords.map(r => ({ name: r.fullName, origin: r.origin }))
        }),
      });
      
      if (!response.ok) throw new Error('Analysis failed');
      
      const aiData = await response.json();
      
      // Save to Firestore
      const newRecord = {
        ...aiData.structured_data,
        fullName: aiData.structured_data.full_name,
        origin: aiData.structured_data.place_of_origin,
        currentShelter: aiData.structured_data.current_shelter,
        vulnerabilityScore: aiData.structured_data.vulnerability_score,
        priorityTier: aiData.structured_data.priority_tier,
        immediateNeeds: aiData.structured_data.immediate_needs,
        reasoning: aiData.structured_data.scoring_reasoning,
        english_summary: aiData.english_summary,
        french_summary: aiData.french_summary,
        pidgin_summary: aiData.pidgin_summary,
        status: 'pending',
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      };
      
      const docRef = await addDoc(collection(db, 'idps'), newRecord);
      setSelectedReport({ id: docRef.id, ...newRecord } as IDPRecord);
      setIntakeText('');
      setFormData({ fullName: '', age: '', sex: 'male', origin: '', shelter: '', needs: '' });
      if (appRole === 'IDP') setShowSuccess(true);
    } catch (error) {
      console.error('SafeTrace Error:', error);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleValidate = async (id: string) => {
    if (userProfile?.role !== 'admin') return;
    try {
      await updateDoc(doc(db, 'idps', id), { 
        status: 'validated',
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `idps/${id}`);
    }
  };

  const getPriorityColor = (tier: string) => {
    switch (tier) {
      case 'CRITICAL': return 'text-red-500 bg-red-500/10 border-red-500/20';
      case 'HIGH': return 'text-orange-500 bg-orange-500/10 border-orange-500/20';
      case 'MEDIUM': return 'text-yellow-500 bg-yellow-500/10 border-yellow-500/20';
      case 'LOW': return 'text-green-500 bg-green-500/10 border-green-500/20';
      default: return 'text-gray-500 bg-gray-500/10 border-gray-500/20';
    }
  };

  if (loading) return (
    <div className="min-h-screen bg-[#0A0B0D] flex items-center justify-center">
      <div className="w-12 h-12 border-4 border-orange-600/20 border-t-orange-600 rounded-full animate-spin" />
    </div>
  );

  if (!currentUser) return (
    <div className="min-h-screen bg-[#0A0B0D] flex flex-col items-center justify-center p-6 text-center">
      <div className="w-20 h-20 bg-orange-600 rounded-2xl flex items-center justify-center text-black mb-8 shadow-2xl shadow-orange-600/20">
        <Shield size={48} />
      </div>
      <h1 className="text-4xl font-black uppercase tracking-tighter mb-4 text-white">SafeTrace AI</h1>
      <p className="text-[#8E9299] max-w-sm mb-8 font-mono text-xs leading-relaxed uppercase tracking-widest">
        Emergency humanitarian intelligence gateway. Restricted access. Authenticate to begin field operations.
      </p>
      <button 
        onClick={handleLogin}
        className="flex items-center gap-3 bg-white text-black px-8 py-4 rounded-xl font-black uppercase tracking-widest hover:bg-orange-600 transition-all active:scale-95"
      >
        <LogIn size={20} />
        Initialize Authentication
      </button>
    </div>
  );

  if (!appRole) return (
    <div className="min-h-screen bg-[#0A0B0D] flex flex-col items-center justify-center p-6 bg-[radial-gradient(circle_at_center,_#1A1D23_0%,_#0A0B0D_100%)]">
      <div className="text-center mb-12">
        <h2 className="text-sm font-mono text-orange-500 uppercase tracking-[0.3em] mb-2">Access Granted</h2>
        <h1 className="text-4xl font-black text-white uppercase tracking-tighter">Select Operation Mode</h1>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl w-full">
        <button 
          onClick={() => setAppRole('IDP')}
          className="group relative bg-[#0F1115] border border-[#2D3036] p-10 text-left hover:border-orange-600 transition-all overflow-hidden"
        >
          <div className="relative z-10">
            <User size={32} className="text-orange-600 mb-6 group-hover:scale-110 transition-transform" />
            <h3 className="text-2xl font-black text-white mb-2 uppercase italic tracking-tighter">IDP Submission</h3>
            <p className="text-xs text-[#8E9299] font-mono leading-relaxed uppercase">Direct registration portal for displaced citizens. Fast-track needs assessment.</p>
          </div>
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <Plus size={80} />
          </div>
        </button>
        <button 
          onClick={() => setAppRole('NGO')}
          className="group relative bg-[#0F1115] border border-[#2D3036] p-10 text-left hover:border-orange-600 transition-all overflow-hidden"
        >
          <div className="relative z-10">
            <Shield size={32} className="text-orange-600 mb-6 group-hover:scale-110 transition-transform" />
            <h3 className="text-2xl font-black text-white mb-2 uppercase italic tracking-tighter">NGO Command Hub</h3>
            <p className="text-xs text-[#8E9299] font-mono leading-relaxed uppercase">Intelligence dashboard for field workers & admins. Audit, triage, and inventory management.</p>
          </div>
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <TrendingUp size={80} />
          </div>
        </button>
      </div>
      <button 
        onClick={handleLogout}
        className="mt-12 text-[#6A6D73] hover:text-white font-mono text-[10px] uppercase tracking-widest flex items-center gap-2"
      >
        <LogOut size={12} /> Log out and disconnect
      </button>
    </div>
  );

  if (appRole === 'IDP') return (
    <div className="min-h-screen bg-[#0A0B0D] text-[#E0E2E6] font-sans flex flex-col p-6 items-center justify-center">
      <AnimatePresence>
        {showSuccess ? (
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-xl bg-[#0F1115] border border-[#2D3036] p-12 text-center"
          >
            <div className="w-20 h-20 bg-green-500/20 text-green-500 rounded-full flex items-center justify-center mx-auto mb-6 border border-green-500/30">
              <CheckCircle2 size={40} />
            </div>
            <h2 className="text-3xl font-black text-white uppercase italic tracking-tighter mb-4">Report Transmitted</h2>
            <p className="text-sm text-[#8E9299] font-mono leading-relaxed uppercase mb-8">
              Your details have been securely uploaded to the SafeTrace intelligence grid. NGO workers will review your needs shortly.
            </p>
            <button 
              onClick={() => setShowSuccess(false)}
              className="px-8 py-3 bg-white text-black font-black uppercase tracking-widest hover:bg-orange-600 transition-all"
            >
              Submit Another Report
            </button>
            <button 
              onClick={() => { setAppRole(null); setShowSuccess(false); }}
              className="block w-full mt-6 text-[#6A6D73] hover:text-white font-mono text-[9px] uppercase tracking-widest"
            >
              Exit to main menu
            </button>
          </motion.div>
        ) : (
          <div className="w-full max-w-xl bg-[#0F1115] border border-[#2D3036] p-8 shadow-2xl relative">
            <div className="absolute -top-4 -left-4 bg-orange-600 text-black p-2 font-black text-xs uppercase italic tracking-tighter">
              Rapid Registration Portal
            </div>
            
            <div className="mb-8">
              <h2 className="text-2xl font-black text-white uppercase italic tracking-tighter mb-2">IDP Self-Reporting Form</h2>
              <p className="text-[10px] font-mono text-[#8E9299] uppercase tracking-widest leading-relaxed">
                Please fill in your current details as accurately as possible. This information is shared securely with humanitarian aid coordination teams.
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Full Name</label>
                  <input 
                    type="text" 
                    className="w-full bg-[#0A0B0D] border border-[#2D3036] px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500 transition-colors" 
                    value={formData.fullName}
                    onChange={(e) => setFormData({...formData, fullName: e.target.value})}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Age</label>
                  <input 
                    type="number" 
                    className="w-full bg-[#0A0B0D] border border-[#2D3036] px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500 transition-colors" 
                    value={formData.age}
                    onChange={(e) => setFormData({...formData, age: e.target.value})}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Sex</label>
                  <select 
                    className="w-full bg-[#0A0B0D] border border-[#2D3036] px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500 transition-colors appearance-none"
                    value={formData.sex}
                    onChange={(e) => setFormData({...formData, sex: e.target.value})}
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Village/Origin Division</label>
                  <input 
                    type="text" 
                    className="w-full bg-[#0A0B0D] border border-[#2D3036] px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500 transition-colors"
                    placeholder="e.g. Momo, Boyo"
                    value={formData.origin}
                    onChange={(e) => setFormData({...formData, origin: e.target.value})}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Current Shelter Location</label>
                <input 
                  type="text" 
                  className="w-full bg-[#0A0B0D] border border-[#2D3036] px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500 transition-colors"
                  placeholder="e.g. Mile 4 Junction, Camp A"
                  value={formData.shelter}
                  onChange={(e) => setFormData({...formData, shelter: e.target.value})}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Immediate Needs (Food, Water, Meds etc.)</label>
                <textarea 
                  className="w-full bg-[#0A0B0D] border border-[#2D3036] px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500 h-24 resize-none transition-colors"
                  placeholder="Provide a brief list of what you need most right now..."
                  value={formData.needs}
                  onChange={(e) => setFormData({...formData, needs: e.target.value})}
                />
              </div>

              <button
                onClick={() => handleAnalyze(formData)}
                disabled={isAnalyzing || !formData.fullName}
                className="w-full h-14 bg-orange-600 hover:bg-orange-500 disabled:bg-[#2D3036] disabled:text-[#6A6D73] flex items-center justify-center cursor-pointer transition-all mt-6 shadow-xl shadow-orange-600/20"
              >
                {isAnalyzing ? (
                  <div className="flex items-center gap-3">
                     <div className="w-5 h-5 border-2 border-black/20 border-t-black rounded-full animate-spin" />
                     <span className="text-black font-black uppercase italic tracking-tighter text-lg">Submitting Report...</span>
                  </div>
                ) : (
                  <span className="text-black font-black uppercase italic tracking-tighter text-lg">Transmit Secure Data</span>
                )}
              </button>
            </div>

            <button 
              onClick={() => setAppRole(null)}
              className="mt-8 text-[#6A6D73] hover:text-white font-mono text-[9px] uppercase tracking-widest flex items-center justify-center w-full gap-2 transition-colors"
            >
              <ChevronRight size={10} className="rotate-180" /> Back to mode selection
            </button>
          </div>
        )}
      </AnimatePresence>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0A0B0D] text-[#E0E2E6] font-sans selection:bg-orange-600/30 flex flex-col h-screen overflow-hidden">
      {/* Top Navigation Bar */}
      <header className="h-16 border-b border-[#2D3036] flex items-center justify-between px-8 bg-[#0F1115] shrink-0">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 bg-orange-600 rounded-sm flex items-center justify-center font-bold text-black flex-shrink-0">
            <Shield size={18} />
          </div>
          <div className="flex flex-col">
            <h1 className="text-sm font-bold tracking-widest uppercase leading-none">SafeTrace AI</h1>
            <span className="text-[10px] text-orange-500 font-mono mt-1 uppercase">Bamenda Ops • {userProfile?.role}</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 p-1 bg-[#1A1D23] rounded-lg border border-[#2D3036]">
            <button 
              onClick={() => setActiveTab('intake')}
              className={`px-4 py-1.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === 'intake' ? 'bg-orange-600 text-black' : 'text-[#8E9299] hover:text-white'}`}
            >
              <Plus size={12} className="inline mr-1" /> Intake
            </button>
            {userProfile?.role === 'admin' && (
              <button 
                onClick={() => setActiveTab('admin')}
                className={`px-4 py-1.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === 'admin' ? 'bg-orange-600 text-black' : 'text-[#8E9299] hover:text-white'}`}
              >
                <CheckCircle2 size={12} className="inline mr-1" /> Validation
              </button>
            )}
            <button 
              onClick={() => setActiveTab('inventory')}
              className={`px-4 py-1.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === 'inventory' ? 'bg-orange-600 text-black' : 'text-[#8E9299] hover:text-white'}`}
            >
              <Package size={12} className="inline mr-1" /> Inventory
            </button>
          </div>

          <div className="h-8 w-[1px] bg-[#2D3036]"></div>

          <button onClick={() => { handleLogout(); setAppRole(null); }} className="text-[#6A6D73] hover:text-red-500 transition-colors">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Main Command Center */}
      <main className="flex-1 grid grid-cols-12 gap-px bg-[#2D3036] overflow-hidden">
        {/* Left Pane: Field Report Input & Feed */}
        <section className="col-span-5 bg-[#0A0B0D] flex flex-col overflow-hidden min-w-0">
          <div className="p-6 flex flex-col h-full gap-6">
            {activeTab === 'intake' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-[10px] uppercase tracking-widest text-[#8E9299] font-bold">Field Intake Gateway</h2>
                  <div className="flex gap-1 p-1 bg-[#1A1D23] rounded-lg border border-[#2D3036]">
                    <button 
                      onClick={() => setIntakeMode('freeform')}
                      className={`px-3 py-1 rounded-md text-[9px] font-black uppercase tracking-tighter transition-all ${intakeMode === 'freeform' ? 'bg-[#2D3036] text-white' : 'text-[#6A6D73]'}`}
                    >
                      AI Analysis
                    </button>
                    <button 
                      onClick={() => setIntakeMode('structured')}
                      className={`px-3 py-1 rounded-md text-[9px] font-black uppercase tracking-tighter transition-all ${intakeMode === 'structured' ? 'bg-[#2D3036] text-white' : 'text-[#6A6D73]'}`}
                    >
                      Rapid Form
                    </button>
                  </div>
                </div>

                {intakeMode === 'freeform' ? (
                  <div className="bg-[#0F1115] border border-[#2D3036] p-4 font-mono text-sm leading-relaxed text-[#B0B4BA] relative group focus-within:border-orange-600/50 transition-colors">
                    <textarea
                      className="w-full h-48 bg-transparent border-none p-0 focus:ring-0 resize-none placeholder:text-[#3A3D43]"
                      placeholder="Paste field report, voice transcript, or observer notes..."
                      value={intakeText}
                      onChange={(e) => setIntakeText(e.target.value)}
                    />
                    <div className="absolute bottom-2 right-2 text-[10px] text-[#3A3D43] font-mono">
                      IDP_INTAKE_BAM
                    </div>
                  </div>
                ) : (
                  <div className="bg-[#0F1115] border border-[#2D3036] p-4 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Full Name</label>
                        <input 
                          type="text" 
                          className="w-full bg-[#0A0B0D] border border-[#2D3036] px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500" 
                          value={formData.fullName}
                          onChange={(e) => setFormData({...formData, fullName: e.target.value})}
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Age</label>
                        <input 
                          type="number" 
                          className="w-full bg-[#0A0B0D] border border-[#2D3036] px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500" 
                          value={formData.age}
                          onChange={(e) => setFormData({...formData, age: e.target.value})}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Sex</label>
                        <select 
                          className="w-full bg-[#0A0B0D] border border-[#2D3036] px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
                          value={formData.sex}
                          onChange={(e) => setFormData({...formData, sex: e.target.value})}
                        >
                          <option value="male">Male</option>
                          <option value="female">Female</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Origin Division</label>
                        <input 
                          type="text" 
                          className="w-full bg-[#0A0B0D] border border-[#2D3036] px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
                          placeholder="e.g. Momo, Boyo"
                          value={formData.origin}
                          onChange={(e) => setFormData({...formData, origin: e.target.value})}
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Current Shelter</label>
                      <input 
                        type="text" 
                        className="w-full bg-[#0A0B0D] border border-[#2D3036] px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
                        placeholder="e.g. Mile 4 Junction, Camp A"
                        value={formData.shelter}
                        onChange={(e) => setFormData({...formData, shelter: e.target.value})}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-bold text-[#6A6D73] uppercase tracking-widest">Immediate Needs</label>
                      <textarea 
                        className="w-full bg-[#0A0B0D] border border-[#2D3036] px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500 h-20 resize-none"
                        placeholder="e.g. Food, Medical, Water..."
                        value={formData.needs}
                        onChange={(e) => setFormData({...formData, needs: e.target.value})}
                      />
                    </div>
                  </div>
                )}

                <button
                  onClick={() => intakeMode === 'freeform' ? handleAnalyze() : handleAnalyze(formData)}
                  disabled={isAnalyzing || (intakeMode === 'freeform' ? !intakeText : !formData.fullName)}
                  className="w-full h-12 bg-orange-600 hover:bg-orange-500 disabled:bg-[#2D3036] disabled:text-[#6A6D73] flex items-center justify-center cursor-pointer transition-all active:scale-[0.99]"
                >
                  {isAnalyzing ? (
                    <div className="flex items-center gap-2">
                       <div className="w-4 h-4 border-2 border-black/20 border-t-black rounded-full animate-spin" />
                       <span className="text-black font-bold uppercase tracking-tighter text-sm">Synchronizing Data...</span>
                    </div>
                  ) : (
                    <span className="text-black font-bold uppercase tracking-tighter text-sm">Forward to Admin Hub</span>
                  )}
                </button>
              </div>
            )}

            {activeTab === 'inventory' && (
              <div className="flex flex-col h-full min-h-0">
                <div className="flex items-center justify-between mb-4 shrink-0">
                  <h2 className="text-[10px] uppercase tracking-widest text-[#8E9299] font-bold">Resource Inventory</h2>
                  <button className="text-[10px] text-orange-500 font-bold flex items-center gap-1 group">
                    <Plus size={12} className="group-hover:rotate-90 transition-transform" /> ADD_STOCK
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto space-y-2 custom-scrollbar pr-2">
                   {aidInventory.map(item => (
                     <div key={item.id} className="bg-[#0F1115] border border-[#2D3036] p-4 flex items-center justify-between group hover:border-[#4A4D53] transition-colors">
                        <div>
                           <div className="text-xs font-bold uppercase text-[#E0E2E6]">{item.name}</div>
                           <div className="flex items-center gap-2 mt-1">
                             <div className="w-1 h-1 bg-orange-600 rounded-full"></div>
                             <div className="text-[9px] font-mono text-[#6A6D73] uppercase tracking-wider">{item.type}</div>
                           </div>
                        </div>
                        <div className="flex items-center gap-4">
                           <div className="text-right">
                              <div className="text-xl font-mono font-bold text-white leading-none">{item.quantity}</div>
                              <div className="text-[8px] text-[#3A3D43] font-black uppercase tracking-tighter mt-1">Units In Stock</div>
                           </div>
                           <ChevronRight size={14} className="text-[#2D3036] group-hover:text-orange-500 transition-colors" />
                        </div>
                     </div>
                   ))}
                   {aidInventory.length === 0 && (
                     <div className="h-full flex flex-col items-center justify-center border border-dashed border-[#2D3036] rounded-xl p-12 text-center opacity-40">
                        <Package size={32} strokeWidth={1} className="mb-4" />
                        <span className="text-[10px] font-mono uppercase tracking-widest">No Aid Inventory Detected</span>
                        <p className="text-[9px] mt-2 max-w-[200px]">Initialize the warehouse database to track resource allocation.</p>
                        {userProfile?.role === 'admin' && (
                          <button 
                            onClick={seedInventory}
                            className="mt-6 px-4 py-2 border border-orange-600/50 text-orange-500 text-[10px] font-black uppercase tracking-widest hover:bg-orange-600 hover:text-black transition-all"
                          >
                            Initialize Base Stock
                          </button>
                        )}
                     </div>
                   )}
                </div>
              </div>
            )}

            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-[10px] uppercase tracking-widest text-[#8E9299] font-bold">
                  {activeTab === 'admin' ? 'Pending Validations' : 'Encrypted Audit Feed'}
                </h2>
                <span className="text-[10px] font-mono text-[#6A6D73]">
                  {idpRecords.filter(r => activeTab === 'admin' ? r.status === 'pending' : true).length} NODES
                </span>
              </div>
              <div className="flex-1 overflow-y-auto space-y-px bg-[#2D3036]">
                <AnimatePresence initial={false}>
                  {idpRecords
                    .filter(r => activeTab === 'admin' ? r.status === 'pending' : true)
                    .map((res, i) => (
                    <motion.div
                      key={res.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      onClick={() => setSelectedReport(res)}
                      className={`p-4 cursor-pointer transition-colors flex items-center justify-between gap-4 ${
                        selectedReport?.id === res.id ? 'bg-orange-600/10 border-l-2 border-orange-600' : 'bg-[#0A0B0D] hover:bg-[#0F1115]'
                      }`}
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-bold text-[#E0E2E6] truncate uppercase tracking-tight">{res.fullName}</span>
                        <div className="flex items-center gap-2 mt-1">
                           <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase ${res.status === 'validated' ? 'bg-green-500/10 text-green-500 border border-green-500/20' : 'bg-yellow-500/10 text-yellow-500 border border-yellow-500/20'}`}>
                              {res.status}
                           </span>
                           {res.is_protection_risk && (
                             <span className="bg-red-500/10 text-red-500 text-[8px] font-black px-1.5 py-0.5 rounded border border-red-500/20 uppercase animate-pulse">PROTECTION_RISK</span>
                           )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                         <div className="flex flex-col items-end">
                            <div className="text-[10px] font-mono text-[#8E9299]">V_IDX</div>
                            <div className="text-sm font-mono font-bold text-orange-500 leading-none">{res.vulnerabilityScore}</div>
                         </div>
                         <div className="w-[1px] h-6 bg-[#2D3036]"></div>
                         <ChevronRight size={14} className={`${selectedReport?.id === res.id ? 'text-orange-600' : 'text-[#2D3036]'}`} />
                      </div>
                    </motion.div>
                  ))}
                  {idpRecords.length === 0 && (
                    <div className="h-full bg-[#0F1115] flex flex-col items-center justify-center text-[#3A3D43] p-12 text-center">
                      <Search size={32} strokeWidth={1} className="mb-4" />
                      <span className="text-[10px] font-mono uppercase tracking-widest text-[#6A6D73]">No Displacement Records Detected</span>
                    </div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </section>

        {/* Right Pane: Structured Intelligence / Admin Actions */}
        <section className="col-span-7 bg-[#0A0B0D] flex flex-col overflow-hidden min-w-0">
          <AnimatePresence mode="wait">
            {!selectedReport ? (
              <motion.div 
                initial={{ opacity: 0 }} 
                animate={{ opacity: 1 }}
                className="flex-1 flex flex-col items-center justify-center text-[#3A3D43] p-12 text-center"
              >
                <div className="w-24 h-24 border border-[#2D3036] flex items-center justify-center mb-6 rounded-full">
                  <Shield size={40} strokeWidth={1} />
                </div>
                <h3 className="text-sm font-bold uppercase tracking-widest mb-2">Terminal Ready</h3>
                <p className="text-[10px] font-mono max-w-xs leading-relaxed uppercase">System awaiting node selection. Full triage analysis and validation controls will materialize here.</p>
              </motion.div>
            ) : (
              <motion.div
                key={selectedReport.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex-1 p-6 flex flex-col overflow-hidden"
              >
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-[10px] uppercase tracking-widest text-[#8E9299] font-bold">Analysis Payload</h2>
                  <div className="flex gap-2">
                    {selectedReport.is_duplicate && (
                      <span className="text-[9px] bg-red-900/30 text-red-400 border border-red-800/50 px-2 py-0.5 font-mono animate-pulse">DUPLICATE_FLAG</span>
                    )}
                    <span className="text-[9px] bg-green-900/30 text-green-400 border border-green-800/50 px-2 py-0.5 font-mono">ENCRYPTION_SAFE</span>
                  </div>
                </div>

                {/* Score Grid */}
                <div className="grid grid-cols-3 gap-px bg-[#2D3036] border border-[#2D3036] mb-6 shrink-0 shadow-2xl shadow-black">
                  <div className="bg-[#0F1115] p-5 flex flex-col items-center justify-center">
                    <span className="text-[9px] text-[#8E9299] uppercase mb-2 tracking-widest font-bold">Vulnerability</span>
                    <span className="text-5xl font-mono font-bold text-orange-500 leading-none">{selectedReport.vulnerabilityScore}</span>
                  </div>
                  <div className="bg-[#0F1115] p-5 flex flex-col items-center justify-center border-x border-[#2D3036]">
                    <span className="text-[9px] text-orange-500 uppercase mb-2 tracking-widest font-bold">Priority Tier</span>
                    <span className="text-2xl font-black tracking-tighter text-white leading-none uppercase">{selectedReport.priorityTier}</span>
                  </div>
                  <div className="bg-[#0F1115] p-5 flex flex-col items-center justify-center">
                    <span className="text-[9px] text-[#8E9299] uppercase mb-2 tracking-widest font-bold">Status</span>
                    <span className={`text-xl font-mono font-bold leading-none uppercase ${selectedReport.status === 'validated' ? 'text-green-500' : 'text-yellow-500'}`}>
                      {selectedReport.status}
                    </span>
                  </div>
                </div>

                {/* Details Container */}
                <div className="flex-1 bg-[#0F1115] border border-[#2D3036] overflow-hidden flex flex-col min-h-0">
                  <div className="grid grid-cols-2 border-b border-[#2D3036] shrink-0">
                    <div className="p-4 border-r border-[#2D3036] flex flex-col">
                      <span className="text-[9px] uppercase text-[#6A6D73] font-bold mb-1 tracking-wider">Identified Subject</span>
                      <span className="text-sm font-bold text-[#E0E2E6] uppercase">{selectedReport.fullName}</span>
                    </div>
                    <div className="p-4 flex flex-col">
                      <span className="text-[9px] uppercase text-[#6A6D73] font-bold mb-1 tracking-wider">Demographic Stats</span>
                      <div className="flex items-center gap-4 text-xs font-mono">
                        <span>AGE: <span className="text-white font-bold">{selectedReport.age}</span></span>
                        <span>SEX: <span className="text-white font-bold uppercase">{selectedReport.sex}</span></span>
                      </div>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 border-b border-[#2D3036] shrink-0">
                    <div className="p-4 border-r border-[#2D3036] flex flex-col">
                      <span className="text-[9px] uppercase text-[#6A6D73] font-bold mb-1 tracking-wider">Division of Origin</span>
                      <span className="text-xs font-medium text-[#B0B4BA]">{selectedReport.origin}</span>
                    </div>
                    <div className="p-4 flex flex-col">
                      <span className="text-[9px] uppercase text-[#6A6D73] font-bold mb-1 tracking-wider">Shelter Location</span>
                      <span className="text-sm font-medium text-[#B0B4BA]">{selectedReport.currentShelter}</span>
                    </div>
                  </div>

                  <div className="p-4 border-b border-[#2D3036] shrink-0">
                    <span className="text-[9px] uppercase text-[#6A6D73] font-bold block mb-3 tracking-wider">Critical Resource Needs</span>
                    <div className="flex flex-wrap gap-2">
                      {selectedReport.immediateNeeds.map((need, idx) => (
                        <span key={idx} className="px-2 py-0.5 bg-orange-600/10 border border-orange-600/30 text-orange-500 text-[9px] font-mono font-bold uppercase">
                          {need.replace(/\s+/g, '_')}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="p-5 flex-1 overflow-y-auto custom-scrollbar">
                    <span className="text-[9px] uppercase text-[#8E9299] font-bold block mb-2 tracking-widest">Intelligence Narrative</span>
                    <p className="text-xs text-[#B0B4BA] leading-relaxed font-mono">
                      {selectedReport.reasoning}
                    </p>
                  </div>

                  {userProfile?.role === 'admin' && selectedReport.status === 'pending' && (
                    <div className="p-4 bg-orange-600 flex items-center justify-between shrink-0">
                      <div className="flex items-center gap-2 text-black">
                        <AlertTriangle size={16} />
                        <span className="text-[10px] font-black uppercase tracking-widest">Admin Validation Required</span>
                      </div>
                      <button 
                        onClick={() => handleValidate(selectedReport.id)}
                        className="bg-black text-white px-6 py-2 rounded text-[10px] font-black uppercase tracking-widest hover:bg-[#2A2A2A] transition-all"
                      >
                        Authorize & Validate
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </main>

      {/* Bottom Summary Ticker */}
      <footer className="h-40 border-t border-[#2D3036] bg-[#0F1115] grid grid-cols-3 shrink-0">
        <div className="p-5 border-r border-[#2D3036] flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-1.5 h-1.5 bg-blue-500 rounded-full"></div>
            <span className="text-[10px] font-black uppercase tracking-widest text-blue-400">English Digest</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            <p className="text-[11px] text-[#8E9299] leading-relaxed italic">
              {selectedReport?.english_summary || "System idling. Awaiting summary generation..."}
            </p>
          </div>
        </div>
        <div className="p-5 border-r border-[#2D3036] flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-1.5 h-1.5 bg-red-500 rounded-full"></div>
            <span className="text-[10px] font-black uppercase tracking-widest text-red-500">Résumé Français</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            <p className="text-[11px] text-[#8E9299] leading-relaxed italic">
              {selectedReport?.french_summary || "Système en attente..."}
            </p>
          </div>
        </div>
        <div className="p-5 flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-1.5 h-1.5 bg-green-500 rounded-full"></div>
            <span className="text-[10px] font-black uppercase tracking-widest text-green-500">Pidgin Intelligence</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            <p className="text-[11px] text-[#8E9299] leading-relaxed italic">
              {selectedReport?.pidgin_summary || "Mama Safetrace de wait for report..."}
            </p>
          </div>
        </div>
      </footer>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: #0A0B0D; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #2D3036; border-radius: 2px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #EA580C; }
      `}</style>
    </div>
  );
}

