#!/usr/bin/env python3
"""
Slide marker for lecture transcription
Marks slide transitions with timestamps for later reference
"""

import os
import sys
import json
from pathlib import Path
from datetime import datetime

class Colors:
    HEADER = '\033[95m'
    BLUE = '\033[94m'
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'

class SlideMarker:
    def __init__(self):
        self.base_path = Path.home() / '.local/share/alt-live-lecture'
        self.current_file = self.base_path / 'current.txt'
        self.current_slide = 1
        
    def get_current_transcript_info(self):
        """Get info about the currently recording transcript"""
        if not self.current_file.exists():
            return None, None
        
        transcript_path = self.current_file.resolve()
        
        # Parse metadata from transcript file
        try:
            with open(transcript_path, 'r', encoding='utf-8') as f:
                lines = f.readlines()
                course = None
                lecture = None
                for line in lines[:10]:  # Check first 10 lines for metadata
                    if line.startswith('# [') and ']' in line:
                        # Format: # [course] lecture
                        parts = line.strip().split(']', 1)
                        course = parts[0].replace('# [', '').strip()
                        if len(parts) > 1:
                            lecture = parts[1].strip()
                        break
                
                return transcript_path, {'course': course, 'lecture': lecture}
        except Exception as e:
            return transcript_path, None
    
    def get_slides_file_path(self, transcript_path):
        """Get the path for the slides metadata file"""
        # e.g., 2026-03-24-4-1.txt → 2026-03-24-4-1.slides.json
        return transcript_path.with_suffix('.slides.json')
    
    def get_current_line_number(self, transcript_path):
        """Get the current line number in the transcript"""
        try:
            with open(transcript_path, 'r', encoding='utf-8') as f:
                return len(f.readlines())
        except:
            return 0
    
    def load_slides(self, slides_file):
        """Load existing slide markers"""
        if slides_file.exists():
            with open(slides_file, 'r', encoding='utf-8') as f:
                return json.load(f)
        return {'slides': []}
    
    def save_slides(self, slides_file, data):
        """Save slide markers"""
        with open(slides_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
    
    def add_slide_marker(self, slide_num, transcript_path, info):
        """Add a new slide marker"""
        slides_file = self.get_slides_file_path(transcript_path)
        data = self.load_slides(slides_file)
        
        # Initialize metadata if not present
        if 'course' not in data and info:
            data['course'] = info.get('course')
            data['lecture'] = info.get('lecture')
        
        # Get current position
        line_num = self.get_current_line_number(transcript_path)
        timestamp = datetime.now().isoformat()
        
        # Add marker
        marker = {
            'slide': slide_num,
            'timestamp': timestamp,
            'line': line_num
        }
        
        data['slides'].append(marker)
        
        # Save
        self.save_slides(slides_file, data)
        
        return marker
    
    def show_current_slides(self, slides_file):
        """Display current slide markers"""
        if not slides_file.exists():
            print(f"{Colors.YELLOW}No slides marked yet{Colors.ENDC}")
            return
        
        data = self.load_slides(slides_file)
        slides = data.get('slides', [])
        
        if not slides:
            print(f"{Colors.YELLOW}No slides marked yet{Colors.ENDC}")
            return
        
        print(f"\n{Colors.CYAN}Current slide markers:{Colors.ENDC}")
        for s in slides:
            time_str = datetime.fromisoformat(s['timestamp']).strftime('%H:%M:%S')
            print(f"  {Colors.GREEN}Slide {s['slide']}{Colors.ENDC} at {time_str} (line {s['line']})")
        print()
    
    def run(self):
        """Main interactive loop"""
        print(f"{Colors.BOLD}{Colors.HEADER}📊 Slide Marker{Colors.ENDC}")
        print(f"{Colors.BLUE}Mark slide transitions during your lecture{Colors.ENDC}\n")
        
        # Check current transcript
        transcript_path, info = self.get_current_transcript_info()
        
        if not transcript_path:
            print(f"{Colors.RED}❌ No active transcript found!{Colors.ENDC}")
            print(f"Make sure 'alt-lecture start' is running first.")
            sys.exit(1)
        
        slides_file = self.get_slides_file_path(transcript_path)
        
        # Load existing slides to determine current slide number
        data = self.load_slides(slides_file)
        if data.get('slides'):
            self.current_slide = data['slides'][-1]['slide'] + 1
        
        print(f"{Colors.GREEN}✓ Lecture: {info['course']} - {info['lecture']}{Colors.ENDC}")
        print(f"{Colors.GREEN}✓ Transcript: {transcript_path.name}{Colors.ENDC}\n")
        
        self.show_current_slides(slides_file)
        
        print(f"{Colors.BOLD}Commands:{Colors.ENDC}")
        print(f"  {Colors.CYAN}[number]{Colors.ENDC}  - Mark specific slide number")
        print(f"  {Colors.CYAN}[enter]{Colors.ENDC}  - Mark next slide (currently: {self.current_slide})")
        print(f"  {Colors.CYAN}list{Colors.ENDC}     - Show all markers")
        print(f"  {Colors.CYAN}quit{Colors.ENDC}     - Exit\n")
        
        try:
            while True:
                user_input = input(f"{Colors.BOLD}Slide > {Colors.ENDC}").strip().lower()
                
                if user_input in ['q', 'quit', 'exit']:
                    break
                
                elif user_input in ['l', 'list']:
                    self.show_current_slides(slides_file)
                    continue
                
                # Empty input = next slide
                if not user_input:
                    slide_num = self.current_slide
                else:
                    # Try to parse as number
                    try:
                        slide_num = int(user_input)
                    except ValueError:
                        print(f"{Colors.RED}Invalid input. Enter a slide number or press enter.{Colors.ENDC}")
                        continue
                
                # Add marker
                marker = self.add_slide_marker(slide_num, transcript_path, info)
                
                time_str = datetime.fromisoformat(marker['timestamp']).strftime('%H:%M:%S')
                print(f"{Colors.GREEN}✓ Marked Slide {slide_num} at {time_str}{Colors.ENDC}")
                
                # Update current slide for next auto-increment
                self.current_slide = slide_num + 1
                
        except KeyboardInterrupt:
            print(f"\n{Colors.YELLOW}Exiting...{Colors.ENDC}")
        
        print(f"\n{Colors.GREEN}✓ Slide markers saved to: {slides_file}{Colors.ENDC}")

def main():
    marker = SlideMarker()
    marker.run()

if __name__ == '__main__':
    main()
