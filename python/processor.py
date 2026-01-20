import sys
import os
import subprocess
import shutil
import traceback
import torch
import soundfile as sf
import threading

# --- SETUP ENV ---
ffmpeg_bundled_path = os.environ.get("FFMPEG_PATH")
if ffmpeg_bundled_path:
    ffmpeg_dir = os.path.dirname(ffmpeg_bundled_path)
    os.environ["PATH"] = ffmpeg_dir + os.pathsep + os.environ["PATH"]

# --- PATCHES ---
try:
    import torchaudio
    def manual_load(filepath, *args, **kwargs):
        data, samplerate = sf.read(filepath)
        tensor = torch.from_numpy(data).float()
        if tensor.ndim == 2: tensor = tensor.t()
        elif tensor.ndim == 1: tensor = tensor.unsqueeze(0)
        return tensor, samplerate

    def manual_save(filepath, src, sample_rate, **kwargs):
        if src.ndim == 2: src = src.t()
        src_np = src.detach().cpu().numpy()
        sf.write(filepath, src_np, sample_rate)

    torchaudio.load = manual_load
    torchaudio.save = manual_save
except ImportError:
    pass

from demucs import separate

def process_audio(input_file, output_root):
    temp_wav = ""
    try:
        print(f"PYTHON LOG: Processing {input_file}")
        sys.stdout.flush()

        # 1. PRE-CONVERSION
        temp_filename = "temp_conversion.wav"
        temp_wav = os.path.join(output_root, temp_filename)
        executable = ffmpeg_bundled_path if ffmpeg_bundled_path else "ffmpeg"
        
        subprocess.run([executable, "-y", "-i", input_file, temp_wav], check=True, capture_output=True)

        # 2. RUN DEMUCS (STREAMING OUTPUT)
        print("PYTHON LOG: Running AI...")
        sys.stdout.flush()
        
        sys.argv = ["demucs", "-n", "htdemucs", "--two-stems=vocals", "-o", output_root, temp_wav]
        
        # We start Demucs in a way that lets us see its output in real-time
        # Demucs prints progress bars to stderr, so we don't capture it here, 
        # we let it flow through to the parent process (Electron).
        separate.main()

        # 3. CLEANUP
        generated_folder = os.path.join(output_root, "htdemucs", "temp_conversion")
        generated_file = os.path.join(generated_folder, "no_vocals.wav")
        final_output = os.path.join(output_root, "final_no_vocals.wav")
        
        if os.path.exists(generated_file):
            if os.path.exists(final_output): os.remove(final_output)
            shutil.move(generated_file, final_output)
            print(f"SUCCESS|{final_output}")
        else:
            print(f"PYTHON ERROR: Output not found.")
            sys.exit(1)

    except Exception as e:
        print(f"CRITICAL EXCEPTION: {str(e)}")
        sys.exit(1)
    finally:
        if temp_wav and os.path.exists(temp_wav):
            try: os.remove(temp_wav)
            except: pass

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    if len(sys.argv) > 2:
        process_audio(sys.argv[1], sys.argv[2])