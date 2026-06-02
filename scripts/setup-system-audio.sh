#!/bin/bash
#
# Setup Multi-Output Device for system audio capture
#
# Creates a "Multi-Output Device" in macOS Audio MIDI Setup that:
# 1. Sends audio to your normal speakers/headphones
# 2. Also sends it to BlackHole (so Whisper can capture it)
#
# Usage: ./setup-system-audio.sh
#
# After running this:
# 1. Open System Preferences > Sound > Output
# 2. Select "Multi-Output Device"
# 3. Now you hear audio AND it gets captured
#

set -e

echo "🔊 Setting up system audio capture..."
echo ""

# Check if BlackHole is installed
if ! system_profiler SPAudioDataType 2>/dev/null | grep -q "BlackHole"; then
    echo "❌ BlackHole is not installed!"
    echo ""
    echo "Install it first:"
    echo "  brew install --cask blackhole-2ch"
    echo ""
    echo "Then reboot your Mac and run this script again."
    exit 1
fi

echo "✓ BlackHole detected"

# Create Multi-Output Device using AppleScript
# This opens Audio MIDI Setup and guides the user
echo ""
echo "Creating Multi-Output Device..."
echo ""
echo "I'll open Audio MIDI Setup for you."
echo "Please follow these steps:"
echo ""
echo "  1. Click '+' button at bottom left"
echo "  2. Select 'Create Multi-Output Device'"
echo "  3. Check your speakers/headphones AND BlackHole 2ch"
echo "  4. Make sure 'Drift Correction' is checked for BlackHole"
echo "  5. Close Audio MIDI Setup"
echo ""
echo "Press Enter to open Audio MIDI Setup..."
read

open "/System/Applications/Utilities/Audio MIDI Setup.app"

echo ""
echo "After setting up, you need to:"
echo ""
echo "  1. Go to System Settings > Sound > Output"
echo "  2. Select 'Multi-Output Device'"
echo ""
echo "Then you can record system audio with:"
echo "  alt-lecture start -c ie331 -n lecture1 -l en --input blackhole"
echo ""
echo "Or in the app, select 'System Audio (BlackHole)' as input source."
echo ""
echo "✓ Done! You can now capture system audio."
