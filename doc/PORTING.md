# Bringing a VST3 plugin over

1. **Find the sound code that needs no window, file or thread.** Only that moves. If it asks for a few JUCE names, add them to
   `core/shims`. If it asks for many, split it in its own repo first.
2. `npm run new <name>`. In `module.json` list the sources in the plugin's repo and the include folder.
3. In `plugin.cpp` write the parameters and pass `prepare`, `process`, `latency` on.
4. **Compare with native before anything else**: the same input through both, largest difference and time per block. LoudnalyzerWeb has
   such a test.
5. Write the page. A JUCE window does not move: the page is new.
6. What needs time goes to a Worker, what needs files goes to the page.
