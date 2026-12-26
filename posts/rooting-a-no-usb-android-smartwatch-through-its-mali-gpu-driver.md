---
title: "Rooting a No-USB Android Smartwatch Through Its Mali GPU Driver"
description: "A single-device field note on getting root on a sealed NITRO M16 smartwatch without USB or ADB, through an app-uid probe and a 2019 Mali kbase bug."
date: 2026-12-27
updated: 2026-12-26
cover: "images/smartwatch-mali-root-cover.png"
tags: ["android", "security", "reverse-engineering", "smartwatch", "mali"]
---

I bought a "NITRO M16" smartwatch from a marketplace listing. It runs Android 8.1, has Play Store, takes a SIM, and was advertised as a phone on your wrist. The About screen claims 4 GB of RAM and 64 GB of storage. Those numbers come from system properties, not hardware. The real device has about 2 GB of RAM, roughly 10 GB for its data partition, a Unisoc SC9832E SoC, a 4.4.83 kernel, and an Android security patch from September 2019.

The fake specs were annoying, but the real problem was that there was no normal way to debug it. The watch had no USB data path, no ADB over Wi-Fi, no usable developer options, and no way into the bootloader. I wanted to run and inspect my own app on hardware I owned. The device would not let me.

What follows is how I got from that sealed state to root. It is a single-device field note, not a general smartwatch exploit. The hardware work was done in December 2026; this is the cleaned-up write-up from the same notes.

## What the watch actually was

| Item | What the listing or About screen suggested | What was actually there |
|---|---|---|
| Model | NITRO M16 | NITRO M16, with a build fingerprint borrowed from a NYX Mobile NITRO GT |
| RAM | 4 GB | About 1.95 GB visible in /proc/meminfo, exposed as a fake 4 via a property |
| Storage | 64 GB | About 10 GB for /data, exposed as a fake 64 via a property |
| SoC | "phone on your wrist" | Unisoc SC9832E, arm64-v8a |
| OS | Android phone | Android 8.1.0, API 27, user build, release keys |
| Kernel | Not listed | Linux 4.4.83, aarch64, built in September 2026 |
| Security patch | Not listed | 2019-09-05, about seven years before that kernel build |
| GPU | Not listed | Mali r21p0, UK version 11.0, with /dev/mali0 reachable from an app |
| Boot state | Not listed | Locked bootloader, verified boot reporting green |

Two things stood out immediately. First, the RAM and storage numbers were set by persist.sys.dw.fake.ram=4 and persist.sys.dw.fake.rom=64 instead of reporting the actual hardware. Second, the firmware identified itself as another brand's phone. That is the kind of build where the update identity, the boot state, and the product name do not necessarily agree with each other.

The watch was also selling health features that were not real. Its heart-rate, SpO2 and blood-pressure HAL used libc rand() and cached the result, then re-emitted it every 120 ms. That is a separate story about how a cheap wearable gets a "real" sensor reading. It is not evidence for the root chain, so I am not mixing it into this write-up.

## Every normal door was closed

I went through the obvious Android developer paths one by one and recorded the error message rather than guessing.

| Door | What I found |
|---|---|
| USB and fastboot | The charger is a magnetic pogo puck with four pins. Pins 3 and 4 carry D+/D- to charger detection, but Windows never enumerated the watch. The ROM sets persist.sys.usb.config=none. Even after root, binding a USB gadget through configfs did not make the host see it. |
| ADB over Wi-Fi | adbd was stopped. ro.debuggable was 0 and ro.secure was 1. |
| Developer options | Settings and the launcher entry were hidden. Tapping the build number did not trigger anything. The vendor debug screen had a USB-debug preference, but the code that would set it was dead. |
| Dialer service codes | The usual codes did nothing. A vendor APPManager process disables the dialer activity at boot and every five minutes, so the secret-code receiver never got a chance. The corelog showed that pass. |
| The vendor command daemon | The factory test app has a plaintext Unix socket with a shell mode, including a su-style command. From an app uid, SELinux returned Permission denied. |
| System-uid deputies | Several vendor apps run as the system uid. I audited their exported components looking for a path that took an intent extra and reached a privileged action. Nothing gave me an arbitrary command. |
| Silent install | The vendor app store does contain PackageInstaller code that can install without a dialog. No exported entry point accepts a local APK path, and the install table is a package blocklist, not an install channel. |
| Bootloader | Locked. No flashing path, no unlock token, verified boot reporting green. |

None of this was a screen-lock bypass. The watch belonged to me. What was missing was a debug channel.

## The only way in was my own app

A device with no ADB is not a device that refuses to install apps. It can still install an APK when the user allows unknown sources for the file manager. The watch exposed a Bluetooth OBEX Object Push service. From macOS, a small IOBluetooth script sent the APK over that service. Then Files asked for permission to install unknown apps, and I approved the install manually.

That is ordinary user-mediated sideloading. It is not a remote Bluetooth exploit, an installer bypass, or anything novel. It was just the only path that did not need ADB or USB.

The app was called Watch Probe, about 16 KB. It started a foreground service, listened on LAN port 8234, and served an unauthenticated HTTP console to my PC. It also came back on boot. I kept it on my own LAN. It was never exposed to the internet, and I never distributed the APK.

| Endpoint | What it did as the app user |
|---|---|
| / | A small browser console |
| /sh | Ran sh -c as uid 10095, with a timeout and output cap |
| /info | Reported build, ABI, uid, SELinux domain, and root checks |
| /settings | Read Android settings through the Settings API, because the settings CLI was denied |
| /content | Queried and updated ContentProviders through ContentResolver |
| /sock | Connected to vendor Unix sockets to test whether any of them were reachable |
| /native | A native JNI probe: binder, epoll, mappings, process attributes |
| /dl | Loaded a pushed .so and called a named function |

Everything ran as uid 10095 in the untrusted_app SELinux domain. It was not root. It could not read other apps' private data. The entire console was inside Android's ordinary app sandbox. The trick was simply that Android lets an app be a very capable user of its own sandbox.

That ceiling turned out to be enough to start.

## What the app-uid shell could see

The first useful find was the vendor factory test suite, EngineerMode, installed as a system app. Its manifest exposes 129 activities, and most of them open because this build targets API 27 and relies on implicit export rules. The app uid could start them with am start. They included version info, CPU and thread views, battery and modem screens, an APN screen, radio tests, and a logging control screen. I opened the read-only ones. I did not touch NV editing, SIM-lock, RF transmit, or factory reset screens. Calling it a backdoor would be dramatic; it was a factory test tool left reachable from ordinary apps.

The more useful find was the vendor logging tool. It could be enabled from its UI. Once enabled, logcat, kernel logs, modem logs and Wi-Fi logs appeared as plain files under shared storage, including a kmsg file for each boot. My app could read them. For the first time, a kernel panic or an app crash left a trace on the watch that I could collect from my PC on the next boot.

I also found an exported app-lock table that accepted writes from the app uid. I changed one row from 1 to 0. The write stuck through a vendor rewrite pass, and I restored it afterwards. I never proved what that value enforces. It is a writable config table with unknown semantics, not a lock bypass.

There were two other useful pieces. The vendor app store had no reachable silent-install path, so I could not make it install apps for me. The vendor command daemon was closed by SELinux. But the probe could push a native library over HTTP, load it with dlopen, and call it. That gave me an iteration loop without rebuilding the APK. A failed experiment became: push a new .so, run it as the app uid, then read the kmsg file after the next boot.

The app shell gave me visibility, not privilege. The next question was how to turn it into a kernel experiment.

## The CVE I expected to work

The kernel version and patch date pointed straight at CVE-2019-2215, the Binder use-after-free. The app could open /dev/binder, so the basic reachability checks passed. I built nine layouts of the trigger and ran them through the native loop.

Every run accepted the ioctl. None of them reclaimed the freed object. None leaked, none crashed, and the watch stayed up. That was a strange kind of failure, because a broken exploit usually crashes something.

The answer was in the vendor's published kernel source. The binder_thread_release function already carried the POLLFREE fix. It detached a poll-waiting thread from epoll before freeing it, which removes the dangling wait entry the exploit needs. The nine silent runs were consistent with a patched kernel.

I treated that path as closed. One caveat: I did not diff the shipped kernel binary against that source tree. I matched behavior to source, not instruction bytes to source. A better study would verify the binary identity before making a patch claim. Either way, I had no working binder primitive, and the GPU was the one substantial app-reachable kernel surface left.

## The GPU becomes the only road

The app could open /dev/mali0 without an SELinux denial. The driver reported Mali r21p0 with UK version 11.0, a 2019 driver stack on a kernel from 2019-era Android. That is old enough to have known memory-safety problems, and it is also old enough that public exploits for newer Mali hardware do not map cleanly onto it.

The first candidate was CVE-2022-22706, a CPU-write path into page cache through an imported user buffer. Import worked. The CPU mapping looked writable. The first store killed the process, with no useful kernel trace and no changed file. I could not tell whether that was a read-only PTE install or a mapping-type problem on this kernel. I treated the route as a dead end, though I would call it an unexplained failure rather than a complete explanation.

The bug that stayed alive was CVE-2022-20186. The alias creation code in kbase_mem_alias used the pre-fix arithmetic: it checked the product of entry count and stride for overflow, then computed page count from that product. With a deliberately wrapped stride, the check passed and the page count collapsed. The driver accepted a small alias region backed by more entries than the region should hold.

I built a kbase client from the app uid to reach that state. Getting there took a full session, not just one ioctl: version check, flags, GPU properties, memory allocation, import, alias, mmap, job submission. The driver is old enough that it uses cookies for GPU addresses and needs a tracking page mapped first. Those details were another set of dead ends, but none of them was the vulnerability.

The alias arithmetic was. Mapping the alias drove the insert loop. The loop wrote address translation entries past the end of the region. Tearing the alias down removed only the number of pages the region claimed, so some of those entries survived as live GPU mappings pointing at pages the driver had released. That was the first real primitive: a dangling GPU mapping I could steer.

From there the chain became a sequence of increasingly useful memory states. The final shape looks like this:

![The root chain from sealed watch to ADB over Wi-Fi](/images/smartwatch-mali-root-chain.svg)

That diagram is the clean summary. The order I actually discovered it in was much messier.

## From dangling mapping to kernel memory

The driver's memory pool gave me a route from a dangling mapping to page tables. The useful shape was not a random spray. I reserved most of each 2 MB address block with PROT_NONE anonymous mappings and left only the top page free. One-page GPU allocations then landed in predictable spots, one per block. Each of those allocations created a leaf page table. When source pages were released and one of them was recycled as a leaf table, the dangling entry could be pointed at that table's physical page.

The write primitive came from the driver's own GPU clear. I captured the ioctl submission the graphics driver used for a normal draw and retargeted its render-target descriptor at the address I controlled. A scissored clear did not work, and a hand-built fragment job did not work either. What did work was a tiny 2x2 draw: it wrote exactly eight chosen bytes through a redirected GPU mapping. That let me replace one 64-bit leaf entry with a chosen value.

The CPU and GPU views of a dangling mapping are not the same. A CPU store cannot be used to verify it, and the CPU does not see what the GPU's translation sees through a redirected entry. The only oracle was the driver's own MMU dump, exposed through a special mmap handle. I learned to treat the dump as the record and the CPU mapping as a separate address space.

Once I could write a chosen ATE, I could map a page-table page into my own address space. A crafted ATE named the physical page holding a leaf table, and the GPU virtual address that used it became a window into the page table. A store at an offset in that window changed another entry. This is the usual self-map shape, and it gave me a way to aim at other physical pages.

Reading them was harder. The CPU readout of normal GL memory was exact, but mapping an arbitrary physical page as a normal buffer was not the primitive I had. The read path that worked was the vertex fetch. A vertex job's attribute descriptor controls which address the GPU reads. By patching that descriptor and then drawing a 16x16 point grid, the GPU fetched 16-bit attribute words from the page I aimed at and wrote them into a render target. glReadPixels then returned those words bit-for-bit. On this geometry one read returned 512 bytes; larger targets returned up to 16 KiB per submit. The controls in the same process still read their own pages, which is how I knew the redirection was real.

The rate was acceptable for small experiments and bad for scanning. I measured roughly 54 to 76 reads per second in short bursts. In a tight loop only 6 of 64 reads stayed aimed before the fetch fell back to its original page. Re-crafting the ATE every few reads held the aim for roughly 18 to 24 reads per process. The read was therefore arbitrary in target but not continuous in practice. A scan of a 2 GB range would have taken hours even without the decay, and the decay meant every target needed a fresh craft.

I used that slow read to find the kernel image by content and locate init_task. I walked the task list to the probe's task, followed its cred pointer, and read the credential page. A timeline-stream interface also leaked kernel pointer-shaped data, but it named only shared kbase state and could not be translated into a useful object address. The task walk, not the leak, ended up doing the work.

So the primitive set before root was: a chosen 64-bit ATE write, a self-map of page-table pages, a physical read through vertex fetch, a dangling GPU mapping, and enough kernel-structure knowledge to find a live credential. That is a lot of machinery for one exploit, but each piece was measured separately and kept with a negative control.

## Turning memory access into root

The credential layout was the part that felt almost ordinary after the GPU work. The probe process had one cred shared by its threads. Its uid and gid fields were all 10095. I zeroed the four uid qwords, set the capability masks to the full 0x3fffffffff mask for this kernel, and changed the task security SID to the init domain. I set selinux_enforcing to zero as well, because uid 0 with capabilities is still confined if the policy keeps the process in untrusted_app.

The first write attempt missed the credential and landed in another object in the same slab page. That took the probe's HTTP service down until a reboot. After that I read the credential page first, verified the page offset, and used a fresh page-table entry for each qword write. The final payload read back every field it wrote. A shell child reported uid 0, full capabilities, and the toolbox SELinux context. SELinux was permissive. The probe service restarted with the new creds and started adbd on port 5555.

I added a boot hook inside the probe service. On every service start, a worker waited a few seconds, wrote the enforcing flag through the GPU path, retried the credential patch until id returned 0, and started adbd. I also changed the system properties to ro.debuggable=1 and ro.secure=0 and put a non-setuid /system/xbin/su helper that forwards commands to the probe's localhost shell. A fresh boot took about 32 to 36 seconds before the HTTP /info endpoint answered, and roughly another 15 seconds before /sh was root and adbd was listening. That is the timing from one device and one build, not a general benchmark.

The bootloader was never unlocked. The kernel exploit gave root inside a running Android system, then those root permissions were used to edit /system. The edits persisted because this build's /system is raw ext4 without enforcing dm-verity in this configuration, and the vbmeta partition read as zeros. The verified-boot state still reported green. I never fully reconciled that. It is a loose end in the build's trusted-boot story, not something I am claiming as a clean chain.

Root is also conditional. The boot hook lives in the probe app and needs its native helper files. Clearing app data, uninstalling the app, or removing the helpers breaks it. It is not a permanent bootloader unlock or a recoverable firmware modification. I verified survival across three reboots while the app and files stayed installed.

## What failed, and what I would not repeat

A negative result is only useful if it is specific. These are the roads I spent time on and would not take again on this build.

- **CVE-2019-2215:** nine binder layouts, no reclaim, no crash. The vendor source contained the POLLFREE fix. I treated it as patched, with the binary-to-source caveat above.
- **CVE-2022-22706 CPU write:** import and mmap looked fine, the first CPU store killed the probe process. The exact mechanism stayed unexplained.
- **Foreign shader and compute jobs:** I could get a hand-built compute job to report DONE, and I could compile a real shader binary from the app, but my own descriptor graph did not produce memory traffic. The driver's own clear with a retargeted descriptor was the writer that worked.
- **A broad physical scan:** the read aim decayed, and per-read re-crafting made it a targeted tool, not a fast scanner. I used dump-sourced page numbers and task structure rather than blind sweeping.
- **Binder and GPU work in the probe's stale kbase context:** after the alias work, the long-lived probe process sometimes returned EINVAL on a region mmap. The reliable experiment harness became a separate native binary run through /sh.
- **The boot-time init service:** an init.rc service for the root hook was rejected because it had no SELinux domain. The app-path boot hook stayed.

Several of these ended with the probe service dead or the app unable to answer HTTP. Most recovered on the next boot. One wrong cred-slab write did not recover until a reboot. This is why the notes contain retractions: an earlier reading of a page or a descriptor was wrong, and the later correction replaced it. I left the corrections in the record.

## What this is not

This is one NITRO M16, one firmware build, one Unisoc SC9832E, one 4.4.83 kernel, and one Mali r21p0 driver. I did not test a second watch, a second firmware revision, or another SoC. I am not claiming this is a general smartwatch exploit.

It is not a clean stock-to-root reproduction. I do not have a stock firmware image or a documented restore path, and most of the work happened on a watch that already had the probe and helper files on it. The three reboot results prove the boot hook re-roots that modified device. They do not prove a repeatable first root from a sealed watch.

It is not automated. The working payloads use hardcoded physical addresses and binary hashes tied to this build. The chain is a set of native payloads and manual steps, not a one-click rooting tool. The full run has no end-to-end success-rate table. The micro-experiments have repeat counts, and some are strong: the zero-write hit 6 of 6 cells, the redirect succeeded 3 of 3, the chosen-ATE write succeeded 2 of 2. Those numbers describe pieces, not the whole chain.

It is not an internet-facing probe. The HTTP console was on my LAN, without authentication, and never on the public internet. It is not a Bluetooth installer bypass. It was user-approved sideloading. It is not a bootloader unlock. The bootloader stayed locked.

## Disclosure, and what I am not releasing

I disclosed the GPU issue to the vendor. They did not acknowledge it as a vulnerability or commit to a patch. There is no CVE and, as far as I know, no fix for this build. The correct statement is that one affected build is still unpatched; I cannot say how many units or firmware revisions share it.

I am not publishing the full exploit or the private repository. The repository contains the APK signing key and the device IMEI, and the exploit is not something I want to hand out as a turnkey tool for a watch family I have not measured. This post is enough to explain the class of bug, the chain, and the limits without shipping a weaponised package. If a second build is tested and a fix exists, the disclosure picture would need to be revisited.

## Why this stays a field note

I considered turning this into a paper. On the evidence here, it would not survive: one device and one firmware, no clean stock-to-root result, no end-to-end success metric, and no vendor acknowledgement. The only potentially novel part is an end-to-end exploit path against this specific Mali r21p0 DDK. That is worth a technical talk or a field note, not a journal claim about smartwatch security.

The interesting part is still narrower than "a smartwatch got rooted". The normal debug layer was closed, so the attack surface moved down to the graphics driver. An ordinary app could open an old GPU driver, make it corrupt its own page-table state, and use the GPU to read and write physical memory. "No ADB" was never the same thing as "no attack surface".

I still need to test a second firmware build or another device with the same driver. If the alias path and the page-reuse shape are not there, this stays one watch. Until then, the result is what it is: a locked-down watch, a 16 KB app, a patched binder bug, and a Mali GPU bug that was enough to get a root shell and finally run adb on the device I bought.
