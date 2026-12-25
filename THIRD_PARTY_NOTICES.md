# Third-party notices and inspiration

## Nordspur Max vehicle simulation research

PAYDRIK's vehicle model was developed after studying the public **Nordspur Max** source in:

- Repository: https://github.com/Cryptopiy/Opus5.6-ETS2-Clone
- Vehicle motion reference: https://github.com/Cryptopiy/Opus5.6-ETS2-Clone/blob/main/Max/Source/src/drive.js
- Impact deformation reference: https://github.com/Cryptopiy/Opus5.6-ETS2-Clone/blob/main/Max/Source/src/crash.js
- Traffic and vehicle mass reference: https://github.com/Cryptopiy/Opus5.6-ETS2-Clone/blob/main/Max/Source/src/traffic.js

The PAYDRIK modules `src/vehicle-physics.js` and `src/damage-system.js` are newly written browser implementations. They use related high-level simulation ideas such as speed-sensitive steering, wet-road grip, spring-damper suspension, mass-dependent collision response, progressive crush zones and detached impact parts. They do not copy the Nordspur Max source code or its native rendering host.

The Nordspur Max repository is distributed under the **Cryptopiy Attribution License 1.0**. Its attribution notice is:

**Cryptopiy • https://www.youtube.com/@cryptopiy_**

Third-party assets and dependencies mentioned by Nordspur Max retain their own licenses. PAYDRIK does not include Nordspur Max models, textures, maps, sounds or executable files.
