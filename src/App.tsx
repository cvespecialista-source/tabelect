import { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  History, 
  RotateCcw, 
  Sparkles, 
  HelpCircle, 
  Smile, 
  Share2, 
  Users, 
  Music, 
  Ban, 
  MessageCircle, 
  Settings, 
  Volume2, 
  VolumeX, 
  Eye, 
  EyeOff,
  Trophy,
  Check,
  X,
  Maximize,
  Minimize2
} from 'lucide-react';
import { GameSettings } from './components/GameSettings';
import { BoardTile } from './components/BoardTile';
import { TeamCard } from './components/TeamCard';
import { PlusMusicModal } from './components/PlusMusicModal';
import { PodiumModal } from './components/PodiumModal';
import { TeamPhotoModal } from './components/TeamPhotoModal';
import { QuestionCardModal } from './components/QuestionCardModal';
import { MovieQuoteModal } from './components/MovieQuoteModal';
import { TileState, TeamState, IconType } from './types';
import { BASE_ICONS_POOL, shuffleArray } from './constants';
import { Track, HITSTER_DATABASE, getTrackLanguage, isReggaetonOrPopularColombia, getTrackGenreCategory } from './songsData';
import { QuestionSchema, getRandomQuestionForCategories } from './questionsData';
import { getRandomMovieQuote } from './moviesData';

// Professional audio synthesizer with Web Audio API for realistic retro sound effects
const playSynthBeep = (freqs: number[], duration = 0.15, type: OscillatorType = 'sine') => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      
      // Gentle fade in/out to avoid popping clicking sounds
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.15, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.00001, ctx.currentTime + duration - 0.02);
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      osc.start(ctx.currentTime + idx * 0.06);
      osc.stop(ctx.currentTime + idx * 0.06 + duration);
    });
  } catch (err) {
    // Fail silently if browser blocks audio
    console.warn('Audio synthesis not allowed yet:', err);
  }
};

export default function App() {
  const [screen, setScreen] = useState<'config' | 'game'>('config');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showLegend, setShowLegend] = useState(false);
  const [moderatorMode, setModeratorMode] = useState(false);
  const [isMusicModalOpen, setIsMusicModalOpen] = useState(false);
  const [isPodiumOpen, setIsPodiumOpen] = useState(false);
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [activeTileNumber, setActiveTileNumber] = useState<number | null>(null);
  const [editingPhotoIndex, setEditingPhotoIndex] = useState<number | null>(null);

  // States for interactive Question overlay
  const [activeQuestion, setActiveQuestion] = useState<QuestionSchema | null>(null);
  const [showQuestionAnswer, setShowQuestionAnswer] = useState(false);

  // Movie quote modal states
  const [isMovieQuoteModalOpen, setIsMovieQuoteModalOpen] = useState(false);
  const [activeMovieQuote, setActiveMovieQuote] = useState<any | null>(null);
  const [showMovieAnswer, setShowMovieAnswer] = useState(false);

  // Decorative image loading space state
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);

  // Non-blocking confirmation states (to avoid iframe alert/confirm sandbox blocks)
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showGoBackConfirm, setShowGoBackConfirm] = useState(false);

  // Fullscreen state and handler for mobile/desktop optimized screen estate
  const [isFullscreen, setIsFullscreen] = useState(false);
  const toggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen()
          .then(() => setIsFullscreen(true))
          .catch(() => {});
      } else {
        document.exitFullscreen()
          .then(() => setIsFullscreen(false))
          .catch(() => {});
      }
    } catch (e) {
      // Safe fallback
    }
  };

  const handleUpdateTeamPhoto = (teamIndex: number, photoBase64: string) => {
    setTeams(prev => prev.map(t => t.index === teamIndex ? { ...t, photo: photoBase64 } : t));
  };

  // App settings parameters state with detailed music setups
  const [settings, setSettings] = useState({
    numQuestions: 8,
    numHappy: 6,
    numShare: 6,
    numActivities: 6,
    numMusic: 4,
    numMovies: 4,
    numTeams: 5,
    boardSize: 30,
    ageCategory: 'adultos' as 'ninos' | 'jovenes' | 'adultos',
    intensityLevel: 'medio' as 'bajo' | 'medio' | 'alto',
    musicLanguage: 'mixed' as 'en' | 'es' | 'mixed',
    selectedDecades: ['retro', 'retro80', 'retro90', 'retro2000', 'pop'] as string[],
    musicTracksOverridden: [] as (Track | null)[],
    questionCategories: ['Salud', 'Juegos Olímpicos', 'Historia', 'Colombia', 'Deportes', 'Música', 'Ciencia', 'Sociales', 'Matemáticas', 'Inglés', 'Películas', 'Superhéroes'] as string[],
    selectedGenres: ['ROCK', 'METAL', 'INFANTIL', 'BALADAS', 'TANGO', 'REGUETON', 'PLANCHA', 'SALSA', 'MERENGUE', 'HOUSE', 'BOLEROS'] as string[],
  });

  // Keep session-wide unique keys tracking to ensure NO repetition of songs, questions, or movies
  const [usedSongKeys, setUsedSongKeys] = useState<string[]>([]);
  const [usedQuestionKeys, setUsedQuestionKeys] = useState<string[]>([]);
  const [usedMovieKeys, setUsedMovieKeys] = useState<string[]>([]);
  const [loadingContent, setLoadingContent] = useState(false);

  // Track shown question IDs during the session to completely prevent duplicates
  const [usedQuestionIds, setUsedQuestionIds] = useState<string[]>([]);

  // Dynamic game board state
  const [tiles, setTiles] = useState<TileState[]>([]);
  const [teams, setTeams] = useState<TeamState[]>([]);

  // Load state from localStorage on initial mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('retro_tablero_game_state_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.settings) setSettings(parsed.settings);
        if (parsed.tiles) setTiles(parsed.tiles);
        if (parsed.teams) setTeams(parsed.teams);
        if (parsed.screen) setScreen(parsed.screen);
        if (parsed.uploadedImage) setUploadedImage(parsed.uploadedImage);
      }
    } catch (e) {
      console.warn('Error reviving state from localStorage:', e);
    }
  }, []);

  // Save changes to localStorage automatically
  useEffect(() => {
    try {
      if (tiles.length > 0 || teams.length > 0) {
        const stateToSave = {
          settings,
          tiles,
          teams,
          screen,
          uploadedImage
        };
        localStorage.setItem('retro_tablero_game_state_v2', JSON.stringify(stateToSave));
      }
    } catch (e) {
      console.warn('Error syncing state to localStorage:', e);
    }
  }, [settings, tiles, teams, screen, uploadedImage]);

  // Sound play wrappers
  const triggerBeep = (freqs: number[], duration = 0.15, type: OscillatorType = 'sine') => {
    if (soundEnabled) {
      playSynthBeep(freqs, duration, type);
    }
  };

  // Unified dynamic content generator supporting server-side Gemini generation & offline fallback
  const generateGameData = async (
    newSettings: typeof settings,
    shuffledIcons: IconType[]
  ): Promise<TileState[]> => {
    const countQuestions = shuffledIcons.filter(i => i === 'question').length;
    const countMusic = shuffledIcons.filter(i => i === 'music').length;
    const countMovies = shuffledIcons.filter(i => i === 'movie').length;

    const DECADE_CATEGORIES_LOCAL = [
      { id: 'retro', matches: (year: number, track?: Track) => year <= 1979 },
      { id: 'retro80', matches: (year: number, track?: Track) => year >= 1980 && year <= 1989 },
      { id: 'retro90', matches: (year: number, track?: Track) => year >= 1990 && year <= 1999 },
      { id: 'retro2000', matches: (year: number, track?: Track) => year >= 2000 && year <= 2009 },
      { id: 'pop', matches: (year: number, track?: Track) => year >= 2010 },
      { id: 'reggaeton_popular', matches: (year: number, track?: Track) => track ? isReggaetonOrPopularColombia(track) : false }
    ];

    const getMatchingSongsPool = (): Track[] => {
      return HITSTER_DATABASE.filter(track => {
        if (newSettings.musicLanguage === 'es' && getTrackLanguage(track) !== 'es') return false;
        if (newSettings.musicLanguage === 'en' && getTrackLanguage(track) !== 'en') return false;

        if (newSettings.selectedDecades.length === 0) return false;
        const matchedDecade = newSettings.selectedDecades.some(decId => {
          const cat = DECADE_CATEGORIES_LOCAL.find(c => c.id === decId);
          return cat ? cat.matches(track.year, track) : false;
        });
        if (!matchedDecade) return false;

        if (newSettings.selectedGenres && newSettings.selectedGenres.length > 0) {
          const catStr = getTrackGenreCategory(track);
          if (!newSettings.selectedGenres.includes(catStr)) return false;
        }

        return true;
      });
    };

    const matchingPool = getMatchingSongsPool();
    const assignedTracks: Track[] = [];
    newSettings.musicTracksOverridden.forEach(track => {
      if (track) assignedTracks.push(track);
    });

    const getRandomUnassignedTrack = (): Track => {
      const candidates = matchingPool.filter(t => !assignedTracks.some(at => at.id === t.id) && !usedSongKeys.includes(`${t.title} - ${t.artist}`));
      const fallbackDrawPool = candidates.length > 0 ? candidates : (matchingPool.length > 0 ? matchingPool : HITSTER_DATABASE);
      const randomIndex = Math.floor(Math.random() * fallbackDrawPool.length);
      const chosen = fallbackDrawPool[randomIndex] || HITSTER_DATABASE[0];
      assignedTracks.push(chosen);
      return chosen;
    };

    const newlyAssignedIds = new Set<string>();
    const getRandomUnassignedQuestion = (): QuestionSchema | null => {
      const excludeIds = [
        ...usedQuestionIds,
        ...Array.from(newlyAssignedIds)
      ];
      const chosen = getRandomQuestionForCategories(
        newSettings.questionCategories || ['Colombia', 'Salud', 'Historia', 'Juegos Olímpicos', 'Deportes', 'Música', 'Ciencia', 'Sociales', 'Matemáticas', 'Inglés', 'Películas', 'Superhéroes'],
        excludeIds
      );
      if (chosen) {
        newlyAssignedIds.add(chosen.id);
      }
      return chosen;
    };

    setLoadingContent(true);
    try {
      const response = await fetch('/api/generate-game-content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ageCategory: newSettings.ageCategory,
          intensityLevel: newSettings.intensityLevel,
          numQuestions: countQuestions,
          numMusic: countMusic,
          numMovies: countMovies,
          selectedGenres: newSettings.selectedGenres,
          selectedDecades: newSettings.selectedDecades,
          musicLanguage: newSettings.musicLanguage,
          questionCategories: newSettings.questionCategories,
          excludeList: {
            songs: usedSongKeys,
            questions: usedQuestionKeys,
            movies: usedMovieKeys
          }
        })
      });

      const result = await response.json();
      if (result.success && !result.fallback && result.data) {
        const { questions = [], songs = [], movies = [] } = result.data;

        let apiQuestionIdx = 0;
        let apiMusicIdx = 0;
        let apiMovieIdx = 0;

        const generatedTiles: TileState[] = shuffledIcons.map((iconType, idx) => {
          let customTrack: Track | null = null;
          let customQuestion: QuestionSchema | null = null;
          let customMovieQuote: any | null = null;

          if (iconType === 'music') {
            const apiSong = songs[apiMusicIdx++];
            if (apiSong) {
              customTrack = {
                id: apiSong.id || (50000 + idx),
                title: apiSong.title,
                artist: apiSong.artist,
                year: apiSong.year || 2020,
                album: apiSong.album || "Single",
                genre: apiSong.genre || "Pop",
                category: "AI Generated"
              };
              setUsedSongKeys(prev => [...prev, `${apiSong.title} - ${apiSong.artist}`]);
            } else {
              customTrack = getRandomUnassignedTrack();
              if (customTrack) setUsedSongKeys(prev => [...prev, `${customTrack.title} - ${customTrack.artist}`]);
            }
          } else if (iconType === 'question') {
            const apiQ = questions[apiQuestionIdx++];
            if (apiQ) {
              customQuestion = {
                id: apiQ.id || `ai_q_${idx}`,
                category: apiQ.category || "General",
                question: apiQ.question,
                answer: apiQ.answer
              };
              setUsedQuestionKeys(prev => [...prev, apiQ.question]);
            } else {
              customQuestion = getRandomUnassignedQuestion();
              if (customQuestion) setUsedQuestionKeys(prev => [...prev, customQuestion.question]);
            }
          } else if (iconType === 'movie') {
            const apiM = movies[apiMovieIdx++];
            if (apiM) {
              customMovieQuote = {
                id: apiM.id || `ai_m_${idx}`,
                quote: apiM.quote,
                movie: apiM.movie,
                year: apiM.year
              };
              setUsedMovieKeys(prev => [...prev, apiM.quote]);
            } else {
              customMovieQuote = getRandomMovieQuote(newSettings.ageCategory || 'adultos');
              if (customMovieQuote) setUsedMovieKeys(prev => [...prev, customMovieQuote.quote]);
            }
          }

          return {
            number: idx + 1,
            iconType,
            isRevealed: false,
            customTrack,
            customQuestion,
            customMovieQuote,
          };
        });

        setUsedQuestionIds(prev => Array.from(new Set([...prev, ...Array.from(newlyAssignedIds)])));
        return generatedTiles;
      }
    } catch (err) {
      console.warn("Error calling content generation API, falling back to local pool:", err);
    } finally {
      setLoadingContent(false);
    }

    // LOCAL OFFLINE FALLBACK
    let musicIndexCounter = 0;
    const fallbackTiles: TileState[] = shuffledIcons.map((iconType, idx) => {
      let customTrack: Track | null = null;
      let customQuestion: QuestionSchema | null = null;
      let customMovieQuote: any | null = null;

      if (iconType === 'music') {
        const preAssigned = newSettings.musicTracksOverridden[musicIndexCounter];
        if (preAssigned) {
          customTrack = preAssigned;
        } else {
          customTrack = getRandomUnassignedTrack();
          if (customTrack) setUsedSongKeys(prev => [...prev, `${customTrack.title} - ${customTrack.artist}`]);
        }
        musicIndexCounter++;
      } else if (iconType === 'question') {
        customQuestion = getRandomUnassignedQuestion();
        if (customQuestion) setUsedQuestionKeys(prev => [...prev, customQuestion.question]);
      } else if (iconType === 'movie') {
        customMovieQuote = getRandomMovieQuote(newSettings.ageCategory || 'adultos');
        if (customMovieQuote) setUsedMovieKeys(prev => [...prev, customMovieQuote.quote]);
      }

      return {
        number: idx + 1,
        iconType,
        isRevealed: false,
        customTrack,
        customQuestion,
        customMovieQuote,
      };
    });

    setUsedQuestionIds(prev => Array.from(new Set([...prev, ...Array.from(newlyAssignedIds)])));
    return fallbackTiles;
  };

  // Build the game board tiles from configured parameters
  const handleStartGame = async (newSettings: {
    numQuestions: number;
    numHappy: number;
    numShare: number;
    numActivities: number;
    numMusic: number;
    numMovies: number;
    numTeams: number;
    musicLanguage: 'en' | 'es' | 'mixed';
    selectedDecades: string[];
    musicTracksOverridden: (Track | null)[];
    questionCategories: string[];
    boardSize: number;
    ageCategory: 'ninos' | 'jovenes' | 'adultos';
    selectedGenres: string[];
    intensityLevel: 'bajo' | 'medio' | 'alto';
  }) => {
    setSettings({
      ...newSettings,
      numMic: 0
    });

    // 1. Gather specified items as base template list
    const specList: IconType[] = [];
    for (let i = 0; i < newSettings.numQuestions; i++) specList.push('question');
    for (let i = 0; i < newSettings.numHappy; i++) specList.push('happy');
    for (let i = 0; i < newSettings.numShare; i++) specList.push('share');
    for (let i = 0; i < newSettings.numActivities; i++) specList.push('activity');
    for (let i = 0; i < newSettings.numMusic; i++) specList.push('music');
    for (let i = 0; i < newSettings.numMovies; i++) specList.push('movie');

    // 2. Fill remaining tiles (up to boardSize) with random icons from base pool excluding music
    const finalBoardSize = newSettings.boardSize || 30;
    const remainingCount = finalBoardSize - specList.length;
    if (remainingCount > 0) {
      let poolPointer = 0;
      const fallbackList = BASE_ICONS_POOL;
      for (let i = 0; i < remainingCount; i++) {
        specList.push(fallbackList[poolPointer]);
        poolPointer = (poolPointer + 1) % fallbackList.length;
      }
    }

    // 3. Complete shuffle of the layout sequence representation
    const shuffledIcons = shuffleArray(specList);

    // 4. Generate content (AI first, fallback second)
    const initialTiles = await generateGameData(newSettings as any, shuffledIcons);

    // 5. Initialize teams structure
    const initialTeams: TeamState[] = Array.from({ length: newSettings.numTeams }).map((_, idx) => ({
      index: idx,
      name: `Equipo ${idx + 1}`,
      score: 0,
    }));

    setTiles(initialTiles);
    setTeams(initialTeams);
    setScreen('game');
    setShowResetConfirm(false);
    setShowGoBackConfirm(false);

    // Fun opening synth chord sequence
    triggerBeep([392, 494, 587, 784], 0.45); // Sol Major Chord
  };

  // Flip a tile revealed on click (Now soundless upon tile presses, per user instruction)
  const handleRevealTile = (number: number) => {
    setTiles(prev => prev.map(tile => {
      if (tile.number === number) {
        const tileType = tile.iconType;
        if (tileType === 'music') {
          // Open the +MUSIC modal immediately when music tile is clicked, loading its pre-assigned track details
          setActiveTrack(tile.customTrack || null);
          setActiveTileNumber(tile.number);
          setIsMusicModalOpen(true);
        } else if (tileType === 'question') {
          // Open the gorgeous Question overlay card!
          const q = tile.customQuestion || getRandomQuestionForCategories(settings.questionCategories);
          if (q) {
            setActiveQuestion(q);
            setShowQuestionAnswer(false);
            setActiveTileNumber(tile.number);
          }
        } else if (tileType === 'movie') {
          // Open the gorgeous Movie overlay card!
          const q = tile.customMovieQuote || getRandomMovieQuote(settings.ageCategory || 'adultos');
          if (q) {
            setActiveMovieQuote(q);
            setShowMovieAnswer(false);
            setActiveTileNumber(tile.number);
            setIsMovieQuoteModalOpen(true);
          }
        }
        return { ...tile, isRevealed: true };
      }
      return tile;
    }));
  };

  // Modify Team Names
  const handleNameChange = (index: number, newName: string) => {
    setTeams(prev => prev.map(t => t.index === index ? { ...t, name: newName } : t));
  };

  // Adjust Team Scores
  const handleScoreChange = (index: number, amount: number) => {
    setTeams(prev => prev.map(t => {
      if (t.index === index) {
        if (amount > 0) {
          triggerBeep([523.25, 1046.50], 0.2, 'sine'); // High ding
        } else {
          triggerBeep([261.63, 196.00], 0.25, 'triangle'); // Low ding
        }
        return { ...t, score: t.score + amount };
      }
      return t;
    }));
  };

  // Re-roll a different song for the active tile matching current settings constraints (e.g., when a loading/playback error occurs)
  const handleRequestNewTrack = () => {
    const DECADE_CATEGORIES_LOCAL = [
      { id: 'retro', matches: (year: number, track?: Track) => year <= 1979 },
      { id: 'retro80', matches: (year: number, track?: Track) => year >= 1980 && year <= 1989 },
      { id: 'retro90', matches: (year: number, track?: Track) => year >= 1990 && year <= 1999 },
      { id: 'retro2000', matches: (year: number, track?: Track) => year >= 2000 && year <= 2009 },
      { id: 'pop', matches: (year: number, track?: Track) => year >= 2010 },
      { id: 'reggaeton_popular', matches: (year: number, track?: Track) => track ? isReggaetonOrPopularColombia(track) : false }
    ];

    const getMatchingSongsPool = (): Track[] => {
      return HITSTER_DATABASE.filter(track => {
        // Language filter
        if (settings.musicLanguage === 'es' && getTrackLanguage(track) !== 'es') return false;
        if (settings.musicLanguage === 'en' && getTrackLanguage(track) !== 'en') return false;

        // Decade filter
        if (settings.selectedDecades.length === 0) return false;
        const matchedDecade = settings.selectedDecades.some(decId => {
          const cat = DECADE_CATEGORIES_LOCAL.find(c => c.id === decId);
          return cat ? cat.matches(track.year, track) : false;
        });
        if (!matchedDecade) return false;

        // Genre filter
        if (settings.selectedGenres && settings.selectedGenres.length > 0) {
          const catStr = getTrackGenreCategory(track);
          if (!settings.selectedGenres.includes(catStr)) return false;
        }

        return true;
      });
    };

    const matchingPool = getMatchingSongsPool();

    // Gather tracks assigned to all *other* active board tiles to minimize immediate repeats
    const otherAssignedTrackIds = tiles
      .filter(t => t.number !== activeTileNumber && t.iconType === 'music' && t.customTrack)
      .map(t => t.customTrack!.id);

    // Candidates minus other tracks and current failing track
    let candidates = matchingPool.filter(t => !otherAssignedTrackIds.includes(t.id));
    if (activeTrack) {
      candidates = candidates.filter(t => t.id !== activeTrack.id);
    }

    const drawPool = candidates.length > 0 ? candidates : (matchingPool.length > 0 ? matchingPool : HITSTER_DATABASE);
    const randomIndex = Math.floor(Math.random() * drawPool.length);
    const newTrack = drawPool[randomIndex] || HITSTER_DATABASE[0];

    // Persist this track onto the active board tile
    setTiles(prev => prev.map(tile => {
      if (tile.number === activeTileNumber) {
        return { ...tile, customTrack: newTrack };
      }
      return tile;
    }));

    // Activate the track for the sintonizador modal
    setActiveTrack(newTrack);
    
    // Play a friendly synth cue
    triggerBeep([440, 554, 659], 0.25, 'sine');
  };

  // Reset/Shuffle board tiles randomly, remaining team scores unchanged!
  const handleResetBoard = async () => {
    const specList: IconType[] = [];
    for (let i = 0; i < settings.numQuestions; i++) specList.push('question');
    for (let i = 0; i < settings.numHappy; i++) specList.push('happy');
    for (let i = 0; i < settings.numShare; i++) specList.push('share');
    for (let i = 0; i < settings.numActivities; i++) specList.push('activity');
    for (let i = 0; i < settings.numMusic; i++) specList.push('music');
    for (let i = 0; i < settings.numMovies; i++) specList.push('movie');

    const finalBoardSize = settings.boardSize || 30;
    const remainingCount = finalBoardSize - specList.length;
    if (remainingCount > 0) {
      let poolPointer = 0;
      const fallbackList = BASE_ICONS_POOL;
      for (let i = 0; i < remainingCount; i++) {
        specList.push(fallbackList[poolPointer]);
        poolPointer = (poolPointer + 1) % fallbackList.length;
      }
    }

    const shuffledIcons = shuffleArray(specList);

    // Generate content with duplicate-free AI curation or local fallback
    const shuffledTiles = await generateGameData(settings, shuffledIcons);

    setTiles(shuffledTiles);
    triggerBeep([329.63, 392.00, 523.25, 659.25], 0.3); // Fresh board shuffle chord sound
  };

  // Reveal all tiles (Moderator view helper)
  const handleRevealAll = () => {
    setTiles(prev => prev.map(tile => ({ ...tile, isRevealed: true })));
    triggerBeep([440, 554, 659, 880], 0.4);
  };

  // Hide all tiles
  const handleHideAll = () => {
    setTiles(prev => prev.map(tile => ({ ...tile, isRevealed: false })));
    triggerBeep([880, 659, 554, 440], 0.35);
  };

  // Calculate highest score and top team index
  const leadingScore = useMemo(() => {
    if (teams.length === 0) return 0;
    return Math.max(...teams.map(t => t.score));
  }, [teams]);

  const revealedCount = useMemo(() => {
    return tiles.filter(t => t.isRevealed).length;
  }, [tiles]);

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between selection:bg-sky-500/30 font-sans">
      
      {/* HEADER BAR */}
      <header className="border-b border-slate-800 bg-slate-950/60 backdrop-blur-md sticky top-0 z-50 px-4 py-3 md:py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600 p-2.5 rounded-xl text-white shadow-lg shadow-blue-500/20">
              <Sparkles className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h1 className="text-lg md:text-xl font-extrabold tracking-tight font-display bg-gradient-to-r from-white via-sky-200 to-sky-400 bg-clip-text text-transparent">
                TABLERO ELECTRÓNICO
              </h1>
              <p className="text-[10px] md:text-xs text-sky-400 font-semibold tracking-wider flex items-center space-x-1 uppercase">
                <span>by Carlos Villegas</span>
                <span className="text-slate-600">•</span>
                <span className="text-slate-400">Moderador premium</span>
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {/* Legend toggler (only visible in game screen) */}
            {screen === 'game' && (
              <button
                onClick={() => {
                  setShowLegend(!showLegend);
                  triggerBeep([500], 0.08);
                }}
                className={`text-xs font-bold px-3 py-1.5 rounded-lg border-2 transition-all cursor-pointer ${
                  showLegend 
                    ? 'bg-sky-500/20 border-sky-400 text-sky-300' 
                    : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
                id="btn-toggle-legend"
              >
                Lista de Íconos
              </button>
            )}

            {/* Sound Toggle */}
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="p-2 rounded-lg bg-slate-850 border border-slate-700 hover:border-slate-500 text-slate-300 hover:text-white transition-all cursor-pointer"
              title={soundEnabled ? "Silenciar efectos de sonido" : "Activar efectos de sonido"}
              id="sound-toggle-btn"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {/* Fullscreen Option */}
            <button
              onClick={toggleFullscreen}
              className="p-2 rounded-lg bg-slate-850 border border-slate-700 hover:border-emerald-500 hover:text-emerald-300 text-slate-300 transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold"
              title={isFullscreen ? "Salir de pantalla completa" : "Pantalla Completa (Ocultar dirección)"}
              id="fullscreen-toggle-btn"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-4 h-4 text-rose-400" />
                  <span className="hidden md:inline">Normal</span>
                </>
              ) : (
                <>
                  <Maximize className="w-4 h-4 text-emerald-400" />
                  <span className="hidden md:inline">Pantalla Completa</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* CORE WRAPPER */}
      <main className="flex-grow flex items-center justify-center p-4 md:p-6 lg:p-8">
        <AnimatePresence mode="wait">
          {screen === 'config' ? (
            /* CONFIGURATION VIEW */
            <motion.div
              key="config-screen"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.25 }}
              className="w-full flex justify-center"
            >
              <GameSettings 
                onStart={handleStartGame} 
                uploadedImage={uploadedImage}
                onImageUpload={setUploadedImage}
              />
            </motion.div>
          ) : (
            /* ACTIVE GAMEPLAY VIEW */
            <motion.div
              key="game-screen"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full max-w-7xl flex flex-col space-y-6 md:space-y-8 animate-[fadeIn_0.5s_ease-out]"
              id="game-active-layout"
            >
              {/* DISPLAY SPONSOR/DECORATIVE BANNER AT THE TOP OF SECOND GAME WINDOW (TABLERO ELECTRÓNICO) */}
              {uploadedImage && (
                <div 
                  className="mx-auto bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center p-2 mb-2 hover:scale-[1.01] transition-transform duration-300"
                  style={{
                    width: '790px',
                    height: '280px', // Perfect landscape ratio so it serves as a gorgeous scoreboard billboard! (and doesn't crowd out the bottom tiles)
                    maxWidth: '100%',
                  }}
                  id="game-image-banner-billboard"
                >
                  <img 
                    src={uploadedImage} 
                    alt="Imagen Cargada del Tablero" 
                    className="w-full h-full object-contain rounded-2xl" 
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}
              {/* GAME STATS / TOOLBAR */}
              <div className="flex flex-col lg:flex-row gap-4 items-center justify-between bg-slate-950/40 p-4 border border-slate-800 rounded-2xl">
                <div className="flex flex-col space-y-1.5 w-full lg:w-auto">
                  <div className="flex items-center space-x-3 text-xs text-slate-400 font-mono tracking-widest uppercase">
                    <span>Estado del Tablero</span>
                    <span className="text-slate-700 font-bold">•</span>
                    <span className="text-sky-400 font-bold">{revealedCount} / {settings.boardSize || 30} Revelados</span>
                  </div>
                  
                  {/* Visual tracker bar */}
                  <div className="w-full lg:w-72 bg-slate-800 h-2 rounded-full overflow-hidden">
                    <motion.div 
                      className="bg-gradient-to-r from-sky-400 to-indigo-500 h-full fill-indigo-400"
                      initial={{ width: 0 }}
                      animate={{ width: `${(revealedCount / (settings.boardSize || 30)) * 100}%` }}
                      transition={{ duration: 0.3 }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 justify-end w-full lg:w-auto">
                  
                  {/* Non-Blocking Inline Reset Confirmation instead of alert confirm popup */}
                  {showResetConfirm ? (
                    <motion.div 
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="flex items-center space-x-2 bg-amber-500/10 border border-amber-500/50 px-3 py-1.5 rounded-xl"
                    >
                      <span className="text-[10px] font-bold text-amber-200 font-mono">¿Mezclar de nuevo?</span>
                      <button
                        onClick={() => {
                          handleResetBoard();
                          setShowResetConfirm(false);
                          setShowLegend(false);
                        }}
                        className="px-2 py-0.5 bg-emerald-500 text-white rounded text-[10px] font-black cursor-pointer uppercase hover:bg-emerald-600 shadow"
                      >
                        Sí, Mezclar
                      </button>
                      <button
                        onClick={() => setShowResetConfirm(false)}
                        className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded text-[10px] font-bold cursor-pointer hover:bg-slate-700"
                      >
                        No
                      </button>
                    </motion.div>
                  ) : (
                    /* Reset/Regen Board button */
                    <button
                      onClick={() => {
                        setShowResetConfirm(true);
                        setShowGoBackConfirm(false);
                      }}
                      className="flex items-center space-x-1.5 px-3.5 py-2 bg-slate-800 border border-slate-700/80 hover:border-slate-500 text-slate-200 hover:text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm"
                      title="Remezclar y ocultar todo interactivos"
                      id="btn-board-shuffle"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Re-mezclar</span>
                    </button>
                  )}

                  {/* PODIUM celebration modal trigger */}
                  <button
                    onClick={() => {
                      setIsPodiumOpen(true);
                      triggerBeep([523.25, 659.25, 783.99, 1046.50], 0.3, 'sine');
                    }}
                    className="flex items-center space-x-1.5 px-3.5 py-2 bg-gradient-to-r from-yellow-500 to-amber-600 hover:from-yellow-600 hover:to-amber-750 text-neutral-950 border border-yellow-400 font-extrabold rounded-xl text-xs transition-all cursor-pointer shadow-md shadow-yellow-500/10 hover:scale-[1.03]"
                    id="btn-trigger-podium"
                    title="Ver Podium de Campeones con Fotos"
                  >
                    <Trophy className="w-3.5 h-3.5 fill-current" />
                    <span>PODIUM</span>
                  </button>

                  {/* Moderator secret reveal helper */}
                  <button
                    onClick={() => {
                      setModeratorMode(!moderatorMode);
                      triggerBeep([moderatorMode ? 400 : 600], 0.08);
                    }}
                    className={`flex items-center space-x-1.5 px-3.5 py-2 border rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm ${
                      moderatorMode 
                        ? 'bg-amber-500/10 border-amber-500/50 text-amber-300' 
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                    id="btn-moderator-toggle"
                  >
                    {moderatorMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>Panel Creador</span>
                  </button>

                  {/* Non-Blocking Inline Go-Back Confirmation instead of alert confirm popup */}
                  {showGoBackConfirm ? (
                    <motion.div 
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="flex items-center space-x-2 bg-red-500/10 border border-red-500/40 px-3 py-1.5 rounded-xl"
                    >
                      <span className="text-[10px] font-bold text-red-300 font-mono">¿Salir al menú? Puntos se perderán.</span>
                      <button
                        onClick={() => {
                          setScreen('config');
                          setShowGoBackConfirm(false);
                        }}
                        className="px-2 py-0.5 bg-red-650 text-white rounded text-[10px] font-black cursor-pointer hover:bg-red-700 shadow"
                      >
                        Sí, Salir
                      </button>
                      <button
                        onClick={() => setShowGoBackConfirm(false)}
                        className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded text-[10px] font-bold cursor-pointer hover:bg-slate-700"
                      >
                        No
                      </button>
                    </motion.div>
                  ) : (
                    /* Settings / Go Back */
                    <button
                      onClick={() => {
                        setShowGoBackConfirm(true);
                        setShowResetConfirm(false);
                      }}
                      className="flex items-center space-x-1.5 px-3.5 py-2 bg-gradient-to-r from-slate-700 to-slate-850 border border-slate-600 hover:border-slate-400 text-slate-100 hover:text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md"
                      id="btn-config-go-back"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>Configurar</span>
                    </button>
                  )}
                </div>
              </div>

              {/* DYNAMIC LEGEND OR MODERATOR HELP PANEL */}
              <AnimatePresence>
                {showLegend && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 bg-slate-950 p-4 border border-slate-800 rounded-2xl text-xs">
                      <div className="flex items-center space-x-2 text-amber-300">
                        <HelpCircle className="w-4 h-4 text-amber-400 flex-shrink-0" />
                        <span>❓ Pregunta ({settings.numQuestions})</span>
                      </div>
                      <div className="flex items-center space-x-2 text-emerald-300">
                        <Smile className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>😊 Sorpresa ({settings.numHappy})</span>
                      </div>
                      <div className="flex items-center space-x-2 text-sky-300">
                        <Share2 className="w-4 h-4 text-sky-400 flex-shrink-0" />
                        <span>📤 Compartir ({settings.numShare})</span>
                      </div>
                      <div className="flex items-center space-x-2 text-purple-300">
                        <Users className="w-4 h-4 text-purple-400 flex-shrink-0" />
                        <span>👥 Actividad ({settings.numActivities})</span>
                      </div>
                      <div className="flex items-center space-x-2 text-pink-300">
                        <Music className="w-4 h-4 text-pink-400 flex-shrink-0" />
                        <span>🎵 Música ({settings.numMusic})</span>
                      </div>
                      <div className="flex items-center space-x-2 text-red-300">
                        <Ban className="w-4 h-4 text-red-400 flex-shrink-0" />
                        <span>✋ Ceda paso (Comodín)</span>
                      </div>
                      <div className="flex items-center space-x-2 text-teal-300">
                        <MessageCircle className="w-4 h-4 text-teal-400 flex-shrink-0" />
                        <span>💭 Recuerdo (Comodín)</span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* COMPACT INTERACTIVE GAME WORKSPACE WITH BOTTOM SCOREBOARD */}
              <div 
                className="w-full flex flex-col space-y-6 items-center"
                id="gameplay-columns-split"
              >
                {/* BOARD CONTROLS AND 30-TILE INTERACTIVE GRID */}
                <div className="w-full max-w-xl flex flex-col space-y-3 mx-auto" id="board-grid-column">
                  {/* MODERATOR CONTROL BAR */}
                  <AnimatePresence>
                    {moderatorMode && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex flex-col md:flex-row space-y-2 md:space-y-0 items-center justify-between"
                      >
                        <div className="flex items-center space-x-2">
                          <div className="w-2 h-2 bg-amber-500 rounded-full animate-ping" />
                          <span className="text-[10px] font-bold text-amber-300 font-mono uppercase tracking-wider">
                            Controles de Creador
                          </span>
                        </div>

                        <div className="flex gap-1.5">
                          <button
                            onClick={handleRevealAll}
                            className="px-2.5 py-1 bg-amber-500/20 text-amber-300 hover:bg-amber-500 hover:text-neutral-950 font-bold rounded-md text-[10px] transition-all cursor-pointer border border-amber-500/30"
                            id="btn-reveal-all-tiles"
                          >
                            Revelar Todo
                          </button>
                          <button
                            onClick={handleHideAll}
                            className="px-2.5 py-1 bg-slate-800 text-slate-300 hover:text-white font-bold rounded-md text-[10px] transition-all cursor-pointer border border-slate-700"
                            id="btn-hide-all-tiles"
                          >
                            Ocultar Todo
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* 30-BUTTON COMPACT INTERACTIVE GRID */}
                  <div 
                    className="grid grid-cols-5 gap-1.5 sm:gap-2 max-w-[420px] sm:max-w-[450px] md:max-w-[480px] mx-auto w-full"
                    id="main-30-grid"
                  >
                    {tiles.map((tile) => (
                      <BoardTile
                        key={tile.number}
                        number={tile.number}
                        iconType={tile.iconType}
                        isRevealed={tile.isRevealed}
                        onReveal={() => handleRevealTile(tile.number)}
                      />
                    ))}
                  </div>
                </div>

                {/* BOTTOM ALIGNED SCOREBOARD - SPANS MORE OF THE SCREEN WIDTH */}
                <div 
                  className="w-full max-w-7xl bg-slate-950/25 p-4 border border-slate-800 rounded-3xl space-y-3 mx-auto" 
                  id="scores-panel"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800/80 pb-2 gap-2">
                    <div className="flex items-center space-x-2 text-[10.5px] font-bold tracking-widest text-slate-300 uppercase font-mono">
                      <Trophy className="w-4 h-4 text-yellow-500 animate-pulse" />
                      <span>MARCADOR DE EQUIPOS COMPAÑEROS DE COMPETENCIA</span>
                    </div>
                    <span className="text-[9.5px] text-sky-400 font-bold font-mono bg-sky-500/10 px-2 py-0.5 rounded-md border border-sky-500/20">
                      📸 Haz clic en el avatar para subir foto, usar emoji o activar cámara
                    </span>
                  </div>

                  <div 
                    className="flex flex-wrap gap-4 pt-1 px-1 justify-center items-stretch w-full"
                    id="teams-scores-carousel"
                  >
                    {teams.map((team) => (
                      <div key={team.index} className="flex-shrink-0">
                        <TeamCard
                          index={team.index}
                          name={team.name}
                          score={team.score}
                          onNameChange={(newName) => handleNameChange(team.index, newName)}
                          onScoreChange={(amount) => handleScoreChange(team.index, amount)}
                          isLeading={team.score === leadingScore}
                          photo={team.photo}
                          onPhotoClick={(idx) => setEditingPhotoIndex(idx)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-slate-800 bg-slate-950/40 py-3 text-center text-xs text-slate-500 font-mono tracking-wide">
        Tablero Electrónico Interactivo • Diseñado para dinámicas grupales con elegancia.
      </footer>

      {/* +MUSIC MINI GAME TRIVIA BANNER DIALOG OVERLAY */}
      <PlusMusicModal 
        isOpen={isMusicModalOpen} 
        onClose={() => setIsMusicModalOpen(false)} 
        soundEnabled={soundEnabled}
        activeTrack={activeTrack}
        onRequestNewTrack={handleRequestNewTrack}
      />

      {/* PREMIUM PODIUM CELEBRATION OVERLAY */}
      <PodiumModal
        isOpen={isPodiumOpen}
        onClose={() => setIsPodiumOpen(false)}
        teams={teams}
        onUpdateTeamPhoto={handleUpdateTeamPhoto}
        soundEnabled={soundEnabled}
      />

      {/* INDIVIDUAL TEAM PHOTO / CAM / EMOJI CONFIGURATOR MODAL */}
      <TeamPhotoModal
        isOpen={editingPhotoIndex !== null}
        onClose={() => setEditingPhotoIndex(null)}
        teamIndex={editingPhotoIndex ?? 0}
        teamName={editingPhotoIndex !== null ? teams[editingPhotoIndex]?.name : ""}
        currentPhoto={editingPhotoIndex !== null ? teams[editingPhotoIndex]?.photo : undefined}
        onUpdatePhoto={handleUpdateTeamPhoto}
      />

      {/* DYNAMIC QUIZ/QUESTION CARD MODAL OVERLAY */}
      <QuestionCardModal
        isOpen={activeQuestion !== null}
        question={activeQuestion}
        onClose={() => {
          setActiveQuestion(null);
          setShowQuestionAnswer(false);
          setActiveTileNumber(null);
        }}
        showAnswer={showQuestionAnswer}
        setShowAnswer={setShowQuestionAnswer}
        tileNumber={activeTileNumber}
      />

      {/* MOVIE QUOTE FRASES CELEBRES MODAL OVERLAY */}
      <MovieQuoteModal
        isOpen={isMovieQuoteModalOpen}
        quote={activeMovieQuote}
        onClose={() => {
          setIsMovieQuoteModalOpen(false);
          setShowMovieAnswer(false);
          setActiveTileNumber(null);
        }}
        showAnswer={showMovieAnswer}
        setShowAnswer={setShowMovieAnswer}
        tileNumber={activeTileNumber}
      />

      {/* LOADING OVERLAY SINCRO ONLINE */}
      {loadingContent && (
        <div className="fixed inset-0 bg-neutral-950/85 backdrop-blur-md z-[9999] flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md w-full flex flex-col items-center space-y-6">
            <div className="relative flex items-center justify-center">
              <div className="w-20 h-20 border-4 border-sky-500/25 border-t-sky-400 rounded-full animate-spin" />
              <Sparkles className="w-8 h-8 text-sky-400 animate-pulse absolute" />
            </div>
            
            <div className="space-y-2">
              <h3 className="text-xl font-extrabold text-white tracking-tight">Sintonizando Tablero...</h3>
              <p className="text-sm text-neutral-400 font-medium">
                Sincronizando preguntas de trivia, canciones reales y acertijos de películas para la población de:
              </p>
              <div className="inline-block px-3.5 py-1.5 bg-sky-500/10 border border-sky-400/30 text-sky-400 font-extrabold text-xs uppercase tracking-wider rounded-full">
                {settings.ageCategory === 'ninos' ? '👦 Niños (5 a 12 años)' : settings.ageCategory === 'jovenes' ? '⚡ Jóvenes y Adolescentes' : '🍷 Adultos'}
              </div>
              <p className="text-xs text-neutral-500 italic mt-3">
                "Realizando revisión online en tiempo real para un juego 100% libre de repeticiones..."
              </p>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
