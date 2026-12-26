---
title: "Rooting a No-USB Android Smartwatch Through Its Mali GPU Driver"
description: "A single-device field note on getting root on a sealed NITRO M16 smartwatch without USB or ADB, through an app-uid probe and a 2019 Mali kbase bug."
date: 2026-12-27
updated: 2026-12-26
cover: "images/meta.jpg"
tags: ["android", "security", "reverse-engineering", "smartwatch", "mali"]
---

I bought a "NITRO M16" smartwatch from a marketplace listing. It runs Android 8.1, has Play Store, takes a SIM, and is advertised as a phone on your wrist. The About screen claims 4 GB of RAM and 64 GB of storage. Those numbers come from properties, not hardware. The actual device has 2 GB of RAM, about 10 GB for the data partition, a Unisoc SC9832E SoC, a 4.4.83 kernel, and an Android security patch from September 2019.

The fake specs were annoying, but the real problem was that there was no normal way to debug it. The watch had no USB data path, no ADB over Wi-Fi, no usable developer options, and no way into the bootloader. I wanted to run and inspect my own app on hardware I owned. The device would not let me.

This post is what it took to get from that state to root. It is a single-device field note, not a general smartwatch exploit.

## The watch had no normal way in

The charger is a magnetic pogo puck. The four pins include D+/D- on pins 3 and 4, but Windows never saw a device appear. The ROM sets persist.sys.usb.config=none. Even after I had root, binding a USB gadget through configfs did not make the host enumerate it. The electrical path reaches charger detection, not a host data connection.

The software door was shut too:

- adbd was stopped, ro.debuggable was 0, and ro.secure was 1.
- Developer options were hidden, and tapping the build number did nothing.
- The dialer service codes did not work. A vendor APPManager process disables the dialer activity at boot and every five minutes, so the secret-code path never fires.
- The bootloader was locked and verified boot reported green.

None of this was a screen-lock bypass. The watch was mine. What was missing was a debug channel.

## First foothold: an app that is its own shell

With no ADB, I installed my own app over Bluetooth. A small macOS script uses OBEX Object Push to send the APK to the paired watch. Then I allowed "install unknown apps" for Files and approved the install manually. That is ordinary Android sideloading, not an installer bypass.

The app, Watch Probe, is about 16 KB. It runs a foreground service and opens an HTTP console on LAN port 8234. The endpoints gave me a shell as the app uid, read-only access to some settings, ContentResolver access, a Unix socket client, and a native payload loader. Everything ran as uid 10095 in the untrusted_app SELinux domain. It was not root, and the console was LAN-only, never exposed to the internet. It had no authentication, so I kept it on my own LAN and never distributed the APK.

That app-uid shell was enough for reconnaissance. The vendor factory test suite, EngineerMode, has 129 exported activities, and I could launch them with am start. It is a test tool, not a secret backdoor, but it was not supposed to be the normal way to reach the device. More useful, the vendor logging tool could be enabled from its UI. It wrote logcat, kernel logs, modem logs, and Wi-Fi logs to shared storage, where my app could read them. For the first time I had a usable feedback loop. When an experiment crashed the kernel or the app, the next boot left a trace I could read.

I also found an exported app-lock table that accepted writes from the app uid. I changed one row and the change survived the vendor's rewrite pass. I never proved what the value actually enforces. I left it as an unknown instead of calling it a lock bypass.

## The obvious CVE was already patched

The kernel version and patch date made CVE-2019-2215, the Binder use-after-free, an obvious candidate. The app could open /dev/binder and pass the basic reachability checks. I built nine layouts of the trigger and ran them through the native loader. The ioctl was accepted every time, but nothing was reclaimed, nothing leaked, and the watch stayed up.

The answer was in the vendor's kernel source. binder_thread_release carried the POLLFREE fix: it detached a poll-waiting thread from epoll before freeing it. Nine silent failures were consistent with a patched kernel. I treated the path as closed, though I did not diff the shipped kernel binary against that source tree. This was a negative result, not a bug.

## The GPU became the remaining road

The app could open /dev/mali0. That was the only kernel driver that gave an untrusted app something substantial to talk to. The GPU was a Mali r21p0 with UK version 11.0, a 2019 driver stack. It also carried CVE-2022-20186, an accepted alias arithmetic overflow in kbase_mem_alias.

The chain from there was not quick:

1. I built a kbase client from the app uid: handshake, GPU memory allocation, import, alias, and job submission.
2. A crafted alias with a wrapped stride passed the driver's check. Mapping the alias inserted ATEs past the end of the region. Teardown removed only the first entries, leaving live GPU mappings pointing at pages the driver had released.
3. Those pages could come back as page tables. From there I could write a chosen 64-bit ATE, redirect a GPU virtual address at a page the context did not own, and map a page-table page into my own address space.
4. Reading was harder. The cleanest path was to retarget the vertex fetch at the crafted ATE and pull 16-bit words out through a render target. It returned other physical pages bit-for-bit and eventually read the kernel image, init_task, the task list, and the probe's credential.
5. The read primitive had a hard limit. It measured around 54 to 76 reads per second in short bursts, but the aim decayed. In one tight loop only 6 of 64 reads stayed aimed. Re-crafting the ATE every few reads held it for roughly 18 to 24 reads per process. It was not a fast general scanner.
6. The timeline stream leaked kernel pointer-shaped data, but not a usable object address. I found init_task by scanning kernel memory for its content, then walked the task list to the probe's task and its credential. I zeroed the uid fields, set the capability masks to full, and changed the task security SID. SELinux went permissive, the probe re-rooted on every service start, adbd came up on port 5555, and /system/xbin/su became a path to the rooted shell.

Root was observed across three reboots while the probe app and its helper files stayed installed. The watch still has not had its bootloader unlocked. The /system edits persisted because this build's /system has no enforcing dm-verity in this configuration, and the vbmeta partition read as zeros. I never fully reconciled that with the boot state still reporting green. I also found that clearing app data or removing the helper files breaks the loop, so the root is conditional, not a generic unlock.

## What this is and what it is not

This is one NITRO M16, one firmware build, one Unisoc SC9832E, one 4.4.83 kernel, and one Mali r21p0 driver. I did not test a second watch, a second firmware revision, or another SoC. I am not claiming this is a general smartwatch exploit.

It is also not a clean stock-to-root reproduction. I do not have a stock firmware image or a documented restore path, and most of the work happened on a watch that already had the probe and helper files installed. The three reboot results prove that the boot hook re-roots that modified device. They do not prove a repeatable first root from a sealed watch.

The chain is not automated. The working payloads use hardcoded physical addresses and binary hashes for this build. Several experiments ended with the probe service dead, and one bad cred-slab write took the service down until a reboot. The notes contain retractions where an earlier reading of the evidence was wrong. That is normal for this kind of work, but it means the result is a research notebook, not a polished exploit package.

I disclosed the GPU bug to the vendor. They did not acknowledge it as a vulnerability or commit to a patch. There is no CVE and, as far as I know, no fix. I am not publishing the full exploit or the private repository. The repository contains the APK signing key and the device IMEI, and the exploit is not something I want to hand out as a turnkey tool.

## What remains

The interesting part is narrower than "smartwatch security". The app layer was locked down, so the attack surface moved down to the graphics driver. An app-uid process could open a 2019 GPU driver, make the driver corrupt its own page tables, and use the GPU to read and write physical memory. That is a useful case study in why "no ADB" is not the same as "no attack surface".

The next question is whether another firmware build or another device with the same driver has the same path. I may test that on a second watch eventually. Until then, this stays what it is: a single-device result, with real limits and a lot of dead ends, on a watch that now finally runs adb over Wi-Fi.
