window.__havoc = { toRagdoll, heroSplat, splatBody, SPLAT_V, DECALS, osmbRing, osmbShape, WMAT, routeTo, termByK, jobBrolly, JOB_SPECIALS, ATRM, AIR_TERMS, termsInit, termDown, termInfo, BEACH, beachSpots, beachPose, beachInfo, panic, SWIM_Y, FOOD, FOOD_KINDS, foodMenu, openMenu, closeMenu, MENU, collapseStruct, osmbStruct, TWR, TWR_LOOK, towersInit, QST, QDEFS, QBY, questAccept, questDrop, questDone, questAir, openQuests, closeQuests, renderQuests, qSave, qLoad, INV, ITEMS, LOOT, GAS, TNT, BENCH, invSelect, invAdd, invCount, invTake, invUse, invHasGun, toggleInv, openInv, closeInv, throwDynamite, gasAdd, gasIgnite, openBench, closeBench, benchToggle, plateCar, wearArmor, fireWeapon, applyShot, attOn, magSize, gunFx, invSave, invLoad, ARMOR, PLATE, G, VEH, PED, MIS, JOBS, OSMB, STR, HILL, heightAt, hillsRaw, hillsAt, explode, openJobs, closeJobs, jobSetGPS, STEP, abandonMission, HERO, ARMS, WEAPONS, wanted, addHeat, settings, toggleVehicle, explode, getW: () => W, PF, CAM, PERF, startMission, deformAt, enterVehicle2: null, isCop, SKID, spawnPedAt, Vehicle, POLICE_CFG, aiInit, nearestLane, selectWeapon, SHOP, TOUCH, heightAt, STR, BOOM, BM, explode, damageStructsAt, openBigMap, closeBigMap, pumpBlast, PLANES, enterPlane, leavePlane, KEYS, toggleVehicle, NET, netOnPeers, netState, PEER, peerConnect, MECH, MENU, buyItem, STORE_SITES, smashCase, Grid: null, MIS, enterVehicle, HELI, heliDamage, dropBomb, BOMBS, canDeploy, deployChute, syncChute, MISSIONS, CAM, rayCast, THIEF, useCarrot, carrotTarget, carValue, updateThieves, PUG, hookPress, hookRelease, hijackHeli, WEB, PLANE_DEFS, Plane, STORE_LOOK, MED, netHit, CON, conTrigger, FRIENDS, renderMapCounts, BODIES };

Object.assign(window.__havoc, { fireHoming, toggleLock, heliOverhead, stealCandidate, HOMING, BASE_FENCE, FLARE, updateHeli, wantedObj: () => wanted, gt: () => GT, leavePlane, nextStep, POST });
Object.assign(window.__havoc, { TERM, ATC });
Object.assign(window.__havoc, { STAD, pointBlocked });
Object.assign(window.__havoc, { updateTerminal, updateAirTraffic, updateStadiumGame, initStadiumGame });
Object.assign(window.__havoc, { storeFreePoint });
Object.assign(window.__havoc, { camera });
Object.assign(window.__havoc, { KIDS, weaponsBanned, inSchoolGrounds, schoolAlarm });
Object.assign(window.__havoc, { SFX, SND_DATA, SND_LOOPS, openSettings });
Object.assign(window.__havoc, { rbxFoot, rbxZoom, toggleShiftLock, RBX });
Object.assign(window.__havoc, { renderer, scene, renderScene, POST, gameUpdate });
Object.assign(window.__havoc, { DYN, dynRes, updateTreeTiles });
Object.assign(window.__havoc, { STY, TZ, addStyle, loopPoint, shapeLocal });
Object.assign(window.__havoc, { stepVehicle, collideStatic });
Object.assign(window.__havoc, { pugRain, pugToggle, throwPug, throwPugCar, pugCarOK, pugNear, pugBlast, PUG_SITES });
Object.assign(window.__havoc, { ENV, envCompute, lightningStrike, lightningHitCar, TNOW, timeKey, clockU, wxPick, WX });
Object.assign(window.__havoc, { RUB, rubbleChunk, rubbleBlast, structChunks, collapseStruct, hitStruct, damageStructsAt });
Object.assign(window.__havoc, { VOX, voxelize, voxCarve, voxBlast, clearAllDebris, wrapAround });
Object.assign(window.__havoc, { resizeRubble, voxIsSmall, voxPlaneStrike, voxSettle, voxLoads, voxCrashShock, updateVox });
Object.assign(window.__havoc, { PROPS, TZ });
Object.assign(window.__havoc, { BRK, brkHit, brkBreak, brkBlast, initBreakables, updateBreakables });
Object.assign(window.__havoc, { genWorld });
Object.assign(window.__havoc, { indoorPopulate, indoorAlarm, indoorCount, INDOOR, PED });
Object.assign(window.__havoc, { resetPlayerCar, AC, AC_GUNS, callGunship, acView, acFireAt, acShoot, acImpact, acPick, vehGround, roofSmash, exitVehicle, heroShow, roofAt });
Object.assign(window.__havoc, { lanePool, poolPick, randomLanePoint, spawnAI, trafficMul, waterAt, roadSpeed, WMAT, TEX, NAMES, placeAt, streetAt, bmNames });
// v47 spawn menu. Automated tests skip it unless they ask for it (SPAWN.auto = false), so the older tests start as before.
Object.assign(window.__havoc, { SPAWN, spawnSpots, spawnSnap, openSpawn, closeSpawn, spawnGo, spawnHome, spawnFromPause, respawn, playerDown, store });
if (navigator.webdriver) SPAWN.auto = true;
// v48 God mode
Object.assign(window.__havoc, { GOD, godOn, godUpdate, openGod, godClose, godCar, godPlane, godGun, godTabs, godCarRain, godClearWanted, wreckVehicle, damageVehicle, vehicleImpact, crashPlane, damagePlane, heroDamage, saveSettings, settings, PLANE_DEFS, BODIES, APP, wreckVehicle, godOut, godPlaneSave });
Object.assign(window.__havoc, { TERR, V2, terrainAt, layAt, v2BuildingAhead, OSMB, PERTH_OSM, setHCTX: y => { HCTX = y; } });
