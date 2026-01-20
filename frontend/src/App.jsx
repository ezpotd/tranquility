import React, { useState, useMemo, useEffect } from 'react';

function App() {
  const [songsPath, setSongsPath] = useState('');
  const [beatmaps, setBeatmaps] = useState([]);
  const [status, setStatus] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (window.api && window.api.onProgress) {
      window.api.onProgress((val) => setProgress(val));
    }
    return () => {
      if (window.api && window.api.removeProgressListeners) {
        window.api.removeProgressListeners();
      }
    };
  }, []);

  const handleSelectFolder = async () => {
    const path = await window.api.selectFolder();
    if (path) {
      setSongsPath(path);
      const maps = await window.api.scanMaps(path);
      setBeatmaps(maps);
      setStatus('Folder loaded.');
    }
  };

  const filteredMaps = useMemo(() => {
    return beatmaps.filter(map => 
      map.folderName.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [beatmaps, searchTerm]);

  const handleProcessAndSwap = async (audioPath) => {
    setIsProcessing(true);
    setProgress(0);
    setStatus('Processing...');
    
    try {
      const instrumentalPath = await window.api.processAudio(audioPath);
      
      setStatus('Swapping files...');
      // The error thrown from main.js will be caught here
      await window.api.swapAudio(audioPath, instrumentalPath);
      
      setStatus('Success! Vocals removed.');
      const maps = await window.api.scanMaps(songsPath);
      setBeatmaps(maps);
    } catch (err) {
      // Remove the "Error: ..." prefix if it's already in the message
      const msg = err.message.replace('Error invoking remote method \'swap-audio\': Error: ', '');
      setStatus(`❌ ${msg}`);
    }
    
    setIsProcessing(false);
    setProgress(0);
  };

 const handleRestore = async (audioPath) => {
    setStatus('Restoring original audio...');
    try {
      // We await this so we can catch the error if main.js throws it
      const success = await window.api.restoreAudio(audioPath);
      
      if (success) {
        setStatus('Original audio restored.');
        const maps = await window.api.scanMaps(songsPath);
        setBeatmaps(maps);
      }
    } catch (err) {
      // Strip the generic Electron error prefix for a clean message
      const msg = err.message.replace('Error invoking remote method \'restore-audio\': Error: ', '');
      setStatus(`❌ ${msg}`);
    }
  };
  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ margin: 0, color: '#ff66aa' }}>osu! Vocal Remover</h1>
          <button onClick={handleSelectFolder} style={styles.button} disabled={isProcessing}>
            {songsPath ? 'Change Folder' : 'Select Songs Folder'}
          </button>
        </div>
        
        {/* CLEAN PROGRESS BAR */}
        {isProcessing && (
            <div style={{ marginTop: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ flex: 1, height: '8px', backgroundColor: '#333', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${progress}%`, height: '100%', backgroundColor: '#ff66aa', transition: 'width 0.2s linear' }}></div>
                </div>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#ff66aa', width: '40px', textAlign: 'right' }}>
                    {progress}%
                </div>
            </div>
        )}
        
        <p style={{ color: status.startsWith('❌') ? '#ff4444' : '#aaa', marginTop: '10px', fontSize: '14px', fontWeight: status.startsWith('❌') ? 'bold' : 'normal' }}>
            {status}
        </p>
      </header>

      {songsPath && (
        <input 
          type="text" 
          placeholder="Search beatmaps..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={styles.searchInput}
          disabled={isProcessing}
        />
      )}

      <div style={styles.list}>
        {filteredMaps.map((map, i) => (
          <div key={i} style={styles.mapCard}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: '600' }}>{map.folderName}</div>
              <div style={{ fontSize: '11px', color: map.isModified ? '#ff66aa' : '#888' }}>
                {map.isModified ? '✨ INSTRUMENTAL ACTIVE' : 'ORIGINAL AUDIO'}
              </div>
            </div>
            
            <button 
              disabled={isProcessing}
              onClick={() => map.isModified ? handleRestore(map.audioPath) : handleProcessAndSwap(map.audioPath)}
              style={map.isModified ? styles.restoreBtn : styles.removeBtn}
            >
              {map.isModified ? 'Restore' : 'Remove Vocals'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

const styles = {
  container: { padding: '30px', fontFamily: 'sans-serif', backgroundColor: '#121212', color: '#eee', minHeight: '100vh', width: '100vw', margin: 0, boxSizing: 'border-box' },
  header: { marginBottom: '20px', borderBottom: '1px solid #333', paddingBottom: '20px' },
  button: { backgroundColor: '#ff66aa', border: 'none', color: 'white', padding: '10px 20px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' },
  searchInput: { width: '100%', padding: '12px', borderRadius: '6px', border: '1px solid #444', backgroundColor: '#222', color: 'white', marginBottom: '20px', boxSizing: 'border-box' },
  list: { display: 'flex', flexDirection: 'column', gap: '10px' },
  mapCard: { backgroundColor: '#1e1e1e', padding: '15px', borderRadius: '8px', display: 'flex', alignItems: 'center', border: '1px solid #333' },
  removeBtn: { backgroundColor: '#333', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer' },
  restoreBtn: { backgroundColor: '#2d5a2d', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer' }
};

export default App;