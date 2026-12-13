cmake_minimum_required(VERSION 3.22)
project(kimono_discord C)

add_library(discord_partner_sdk SHARED IMPORTED)
set_target_properties(discord_partner_sdk PROPERTIES IMPORTED_LOCATION ${DISCORD_SDK}/android/jniLibs/${ANDROID_ABI}/libdiscord_partner_sdk.so)

add_library(kimono_discord SHARED kimono_discord.c kimono_discord_jni.c)
target_include_directories(kimono_discord PRIVATE ${DISCORD_SDK}/include)
target_link_libraries(kimono_discord discord_partner_sdk log)
